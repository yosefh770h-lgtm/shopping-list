import test from "node:test";
import assert from "node:assert/strict";
import { classify, createHandler, summarize } from "../server/core.js";
import { diff, isShabbat, normalizeBase, toCsv } from "../extension/logic.js";
import { memoryStore } from "./local-server.mjs";

const KEY = "k".repeat(32), T = "A".repeat(22), T0 = Date.parse("2026-01-05T10:00:00Z");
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
  const go = (h, k) => h(new Request("http://x/api/messages", { headers: k ? { "x-tracker-key": k } : {} }));
  const h = createHandler({ store: memoryStore(), key: KEY });
  assert.equal((await go(h)).status, 401);
  assert.equal((await go(h, "wrong")).status, 401);
  assert.equal((await go(h, KEY)).status, 200);
  assert.equal((await go(createHandler({ store: memoryStore(), key: "" }), "")).status, 401);
});
test("תמונה תמיד חוזרת, ומזהה לא מוכר לא נרשם", async () => {
  const store = memoryStore();
  const r = await createHandler({ store, key: KEY })(new Request(`http://x/functions/v1/mail-tracker/p/${T}.gif`));
  assert.equal(r.headers.get("content-type"), "image/gif");
  assert.equal(await store.countEvents(T), 0);
  const down = createHandler({ store: { exists: async () => { throw new Error("db"); } }, key: KEY });
  assert.equal((await down(new Request(`http://x/p/${T}.gif`))).status, 200);
});
test("קלט לא תקין נדחה", async () => {
  const h = createHandler({ store: memoryStore(), key: KEY });
  const post = (body) => h(new Request("http://x/api/register", { method: "POST", headers: { "x-tracker-key": KEY }, body }));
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
