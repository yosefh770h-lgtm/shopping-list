// מריץ את התוסף האמיתי בכרום מול דף שמחקה את מבנה ג'ימייל ומול שרת מקומי
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { createRequire } from "node:module";
import { start, memoryStore } from "./local-server.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const KEY = "test-key-".repeat(4), here = import.meta.dirname, shots = process.env.SHOTS;
const store = memoryStore(KEY), srv = await start(store);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nikra-")), ext = path.join(dir, "ext");
fs.cpSync(path.join(here, "../extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json")));
mf.host_permissions.push("http://localhost/*"); // במקום חלון ההרשאה, שאי אפשר לאשר בבדיקה
mf.optional_host_permissions.push("http://localhost/*");
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf));

const gmail = (q) => `<!doctype html><html dir="rtl"><title>re: x@other.com - ${q} - Gmail</title><body>
<div role="dialog" id="c"><input name="subjectbox" value="הצעת מחיר">
 <div name="to"><span email="Dana@Example.com" data-hovercard-id="dana@example.com">דנה</span></div>
 <table><tr><td><div id="ed" contenteditable="true" role="textbox" g_editable="true">שלום<div class="gmail_quote">ישן<img src="${srv.base}/p/${"Q".repeat(22)}.gif"></div></div></td></tr>
 <tr><td><div class="IZ"><div class="Up"><div class="dC"><div role="button" class="T-I" data-tooltip="‪שליחה (Enter)" tabindex="0" id="send">שליחה</div><div role="button" class="T-I" aria-haspopup="true" id="more">▾</div></div></div></div></td></tr></table></div>
<table><tr class="zA"><td><span email="dana@example.com">דנה</span></td><td><div style="display:flex"><span class="bog"><span data-thread-id="1">הצעת מחיר</span></span></div></td></tr></table>
<div id="msg"></div></body></html>`;

const ctx = await chromium.launchPersistentContext(path.join(dir, "profile"), {
  channel: "chromium", headless: true, deviceScaleFactor: shots ? 2 : 1, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
try {
  await ctx.route("https://mail.google.com/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: gmail(r.request().url().includes("/u/1/") ? "second@gmail.com" : "Me@gmail.com") }));
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const id = new URL(sw.url()).host;
  const pop = await ctx.newPage(); const errs = []; pop.on("pageerror", (e) => errs.push(String(e)));
  await pop.setViewportSize({ width: 420, height: 600 });
  await pop.goto(`chrome-extension://${id}/popup.html`);
  if (shots) await pop.screenshot({ path: shots + "/setup.png" });

  const connect = async (k) => { await pop.fill("[name=base]", srv.base); await pop.fill("[name=key]", k); await pop.click(".primary"); };
  await connect("w".repeat(30));
  await pop.getByText("המפתח שגוי").waitFor();
  // גרסה אישית: config.json בתיקיית התוסף מחבר אותו לבד
  fs.writeFileSync(path.join(ext, "config.json"), JSON.stringify({ base: srv.base, key: KEY }));
  await sw.evaluate(() => chrome.alarms.create("poll", { when: Date.now() }));
  await pop.locator("#list").waitFor();
  await pop.click("#toSettings"); await pop.uncheck("[name=quietShabbat]"); await pop.click("#toSettings"); // שהבדיקה תעבור גם בשבת

  const g = await ctx.newPage(); g.on("pageerror", (e) => errs.push(String(e)));
  await g.goto("https://mail.google.com/mail/u/0/#sent");
  await g.locator('.nikra-toggle[aria-pressed="true"]').waitFor();

  // כיבוי: שום דבר לא נוסף
  await g.click(".nikra-toggle"); await g.click("#send");
  assert.equal(await g.locator("#ed img").count(), 0);
  await g.click(".nikra-toggle"); await g.click("#send");
  assert.equal(await g.locator("#ed img").count(), 1, "תמונה אחת, והישנה מהציטוט הוסרה");
  const src = await g.locator("#ed img").getAttribute("src");
  assert.ok(!src.includes("QQQQ"));
  // ביטול ושליחה מחדש במקלדת: אותו מזהה
  await g.focus("#ed"); await g.keyboard.press("Control+Enter");
  assert.equal(await g.locator("#ed img").getAttribute("src"), src);

  let rows;
  for (let i = 0; i < 40 && !(rows = store.all()).length; i++) await g.waitForTimeout(100);
  await g.waitForTimeout(500);
  rows = store.all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].subject, "הצעת מחיר");
  assert.deepEqual(rows[0].recipients, ["dana@example.com"]);
  assert.equal(rows[0].account, "me@gmail.com");
  assert.equal(rows[0].events.length, 0, "השליחה עצמה לא נספרת כפתיחה");

  // גם אחרי הרישום: טעינה ישירה מתוך דף ג'ימייל נחסמת ולא נספרת
  const loaded = await g.evaluate((s) => new Promise((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = s + "?again"; }), src);
  assert.equal(loaded, false);
  assert.equal(await store.countEvents(rows[0].token), 0);

  // השולח צופה בהודעה שלו
  await g.evaluate((s) => { document.querySelector("#msg").innerHTML = `<img src="https://ci3.googleusercontent.com/x#${s}">`; }, src);
  for (let i = 0; i < 40 && !(await store.countEvents(rows[0].token)); i++) await g.waitForTimeout(100);
  assert.equal(store.all()[0].events[0].kind, "self");

  // הנמען פותח (שעת השליחה מוזזת אחורה כדי לעבור את חלונות ההמתנה)
  const ago = (m) => new Date(Date.now() - m * 6e4).toISOString();
  await store.upsert({ ...rows[0], events: undefined, sent_at: ago(60) });
  await store.addEvent({ token: rows[0].token, kind: "gmail", device: "Gmail", at: ago(12) });
  await store.addEvent({ token: rows[0].token, kind: "open", device: "Android", at: ago(4) });
  const more = (c, subject, recipients, m) => store.upsert({ token: c.repeat(22), subject, recipients, sent_at: ago(m), owner: rows[0].owner, account: "me@gmail.com" });
  await more("B", "<img src=x onerror=alert(1)> סיכום פגישה", ["a@example.com", "b@example.com", "c@example.com"], 60 * 24 * 5);
  await more("C", "חשבונית לחודש טבת", ["office@example.com"], 60 * 26);
  await store.addEvent({ token: "C".repeat(22), kind: "auto", device: "Apple Mail", at: ago(1500) });
  await pop.bringToFront(); await pop.click("#refresh");
  await pop.getByText("נפתח 2 פעמים").waitFor();
  assert.deepEqual(await pop.locator("#tabs b").allTextContents(), ["3", "1", "2", "1"]);
  assert.equal(await pop.locator("#rows img").count(), 0, "נושא של מייל לא הופך לקוד");
  await pop.locator("summary").first().click();
  if (shots) await pop.screenshot({ path: shots + "/list.png" });
  await g.locator('.nikra-mark[data-state="read"]').waitFor();
  const notes = await sw.evaluate(() => chrome.notifications.getAll().then(Object.keys));
  assert.deepEqual(notes.sort(), ["late:" + "B".repeat(22), "open:" + rows[0].token].sort(), "התראה על פתיחה ותזכורת אחת");

  await pop.click("#toSettings"); await pop.uncheck("[name=trackByDefault]");
  await g.locator('.nikra-toggle[aria-pressed="true"]').waitFor();
  if (shots) await pop.screenshot({ path: shots + "/settings.png" });
  await pop.click("#toSettings");
  await pop.locator("summary").nth(1).click();
  const del = pop.locator("details[open] .danger").last(); await del.click(); await del.click();
  await pop.waitForFunction(() => document.querySelectorAll("#rows > li").length === 2);

  assert.equal(await g.locator(".nikra-toggle").count(), 1);

  // חשבון שני באותו דפדפן: פינה נפרדת
  const g2 = await ctx.newPage(); await g2.goto("https://mail.google.com/mail/u/1/#sent");
  await pop.locator("#account option").nth(1).waitFor({ state: "attached" });
  assert.equal(await g2.locator(".nikra-mark").count(), 0, "אין סימונים של החשבון הראשון");
  await pop.selectOption("#account", "second@gmail.com");
  assert.equal(await pop.locator("#rows > li").count(), 0);
  assert.equal(await pop.locator("#tabs b").first().textContent(), "0");
  await pop.selectOption("#account", "me@gmail.com");
  assert.equal(await pop.locator("#rows > li").count(), 2);
  await g2.close();

  assert.match(await pop.locator("#gmail").textContent(), /מחובר והמעקב מוכן/);

  // השרת נופל: הודעה שנשלחת נשמרת בתור
  srv.close();
  await g.bringToFront(); await g.evaluate(() => { document.querySelector("#ed").innerHTML = "חדש"; });
  await g.locator('.nikra-toggle').click().catch(() => {});
  if ((await g.locator(".nikra-toggle").getAttribute("aria-pressed")) === "false") await g.click(".nikra-toggle");
  await g.click("#send"); await g.waitForTimeout(500);
  assert.equal((await sw.evaluate(() => chrome.storage.local.get("queue"))).queue.length, 1);
  assert.deepEqual(errs, []);
  console.log("✓ כל בדיקות התוסף עברו");
} finally { await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
