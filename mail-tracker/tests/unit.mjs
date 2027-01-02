import test from "node:test";
import assert from "node:assert/strict";
import { classify, createHandler, summarize } from "../server/core.js";
import { diff, isShabbat, normalizeBase, toCsv } from "../extension/logic.js";
import { memoryStore } from "./local-server.mjs";

const KEY = "k".repeat(32), SP = "s".repeat(43), SP2 = "z".repeat(43), T = "A".repeat(22), T0 = Date.parse("2026-01-05T10:00:00Z");
const at = (s) => new Date(T0 + s * 1000).toISOString();
const sum = (events, now = T0 + 1e9) => summarize({ token: T, subject: "s", recipients: ["a@b.co"], sent_at: at(0), events }, now);

test("סיווג תוכנות דואר", () => {
  assert.equal(classify("Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)").kind, "gmail");
  assert.equal(classify("Mozilla/5.0").kind, "auto");
  assert.equal(classify("").kind, "auto");
  assert.equal(classify("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)").kind, "open");
});
test("צפייה של השולח לא נספרת, לפני ואחרי הדיווח", () => {
  assert.equal(sum([{ kind: "gmail", at: at(100) }, { kind: "self", at: at(105) }]).status, "none");
  assert.equal(sum([{ kind: "self", at: at(100) }, { kind: "gmail", at: at(103) }]).status, "none");
  assert.equal(sum([{ kind: "self", at: at(100) }, { kind: "gmail", at: at(200) }]).opens.length, 1);
});
test("פתיחה טרייה בג'ימייל ממתינה לדיווח עצמי", () => {
  const e = [{ kind: "gmail", at: at(100) }];
  assert.equal(sum(e, T0 + 105e3).status, "none");
  assert.equal(sum(e, T0 + 125e3).status, "read");
});
test("סריקה מיידית וטעינה אוטומטית הן 'לא ודאי'", () => {
  assert.equal(sum([{ kind: "open", at: at(2) }]).status, "maybe");
  assert.equal(sum([{ kind: "auto", at: at(500) }]).status, "maybe");
});
test("ה-API סגור בלי מפתח נכון, וגם כשלא הוגדר מפתח", async () => {
  const go = (h, k) => h(new Request("http://x/api/messages", { headers: k ? { "x-tracker-key": k, "x-tracker-space": SP } : {} }));
  const h = createHandler({ store: memoryStore(KEY) });
  assert.equal((await go(h)).status, 401);
  assert.equal((await go(h, "wrong")).status, 401);
  assert.equal((await go(h, KEY)).status, 200);
  assert.equal((await go(createHandler({ store: memoryStore() }), KEY)).status, 401);
});
test("תמונה תמיד חוזרת, ומזהה לא מוכר לא נרשם", async () => {
  const store = memoryStore(KEY);
  const r = await createHandler({ store })(new Request(`http://x/functions/v1/mail-tracker/p/${T}.gif`));
  assert.equal(r.headers.get("content-type"), "image/gif");
  assert.equal(await store.countEvents(T), 0);
  const down = createHandler({ store: { find: async () => { throw new Error("db"); } } });
  assert.equal((await down(new Request(`http://x/p/${T}.gif`))).status, 200);
});
test("קלט לא תקין נדחה", async () => {
  const h = createHandler({ store: memoryStore(KEY) });
  const post = (body) => h(new Request("http://x/api/register", { method: "POST", headers: { "x-tracker-key": KEY, "x-tracker-space": SP }, body }));
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("null")).status, 400);
  assert.equal((await post('{"token":"x"}')).status, 400);
});
test("התראה פעם אחת בלבד", () => {
  const m = [{ token: T, status: "read", sentAt: at(0), opens: [{}] }], s = { remindDays: 3 };
  const a = diff(m, {}, s, T0);
  assert.equal(a.opened.length, 1);
  assert.equal(diff(m, a.next, s, T0).opened.length, 0);
  const n = [{ token: T, status: "none", sentAt: at(0), opens: [] }];
  assert.equal(diff(n, {}, s, T0 + 2 * 864e5).late.length, 0);
  const l = diff(n, {}, s, T0 + 3 * 864e5);
  assert.equal(l.late.length, 1);
  assert.equal(diff(n, l.next, s, T0 + 4 * 864e5).late.length, 0);
});
test("שבת, כתובת וקובץ אקסל", () => {
  assert.equal(isShabbat(new Date(2026, 0, 2, 13)), false);
  assert.equal(isShabbat(new Date(2026, 0, 2, 14)), true);
  assert.equal(isShabbat(new Date(2026, 0, 3, 20)), true);
  assert.equal(isShabbat(new Date(2026, 0, 3, 21)), false);
  assert.equal(normalizeBase("https://a.supabase.co/"), "https://a.supabase.co/functions/v1/mail-tracker");
  assert.throws(() => normalizeBase("http://evil.com"));
  assert.match(toCsv([{ subject: '=1+1"', recipients: [], sentAt: "", status: "none", opens: [] }]), /"'=1\+1"""/);
});
test("כל דפדפן רואה רק את שלו, ולא יכול לגעת בשל אחר", async () => {
  const store = memoryStore(KEY), h = createHandler({ store });
  const call = async (sp, path, body) => {
    const r = await h(new Request("http://x/api/" + path, { method: body ? "POST" : "GET", headers: { "x-tracker-key": KEY, ...(sp && { "x-tracker-space": sp }) }, body: body && JSON.stringify(body) }));
    return { status: r.status, ...(await r.json()) };
  };
  assert.equal((await call(null, "messages")).status, 426, "המפתח הכללי לבדו לא פותח נתונים");
  await call(SP, "register", { token: T, account: "Me@x.co", subject: "סודי", recipients: ["b@x.co"] });
  assert.equal((await call(SP, "messages")).messages[0].account, "me@x.co");
  assert.deepEqual((await call(SP2, "messages")).messages, []);
  assert.equal((await call(SP2, "register", { token: T, subject: "x" })).status, 403);
  await call(SP2, "delete", { token: T });
  assert.equal((await call(SP, "messages")).messages[0].subject, "סודי");
  await call(SP2, "self", { token: T, account: "b@x.co" });
  await call(SP, "self", { token: T, account: "b@x.co" }); // הנמען באותו דפדפן, בחשבון אחר
  assert.equal(await store.countEvents(T), 0, "נמען עם התוסף לא נחשב לשולח");
  await call(SP, "self", { token: T, account: "me@x.co" });
  assert.equal(await store.countEvents(T), 1);
});
