// עדכון התוסף כשג'ימייל כבר פתוח: צריך לעבוד בלי רענון הדף
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { createRequire } from "node:module";
import { start, memoryStore } from "./local-server.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const KEY = "test-key-".repeat(4), store = memoryStore(KEY), srv = await start(store);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nikra-")), ext = path.join(dir, "ext");
fs.cpSync(path.join(import.meta.dirname, "../extension"), ext, { recursive: true });
const mf = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json")));
mf.host_permissions.push("http://localhost/*");
const scripts = mf.content_scripts; mf.content_scripts = []; // מתחילים בלי התוסף בדף, כמו לשונית שנפתחה לפני ההתקנה
const save = () => fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(mf)); save();
fs.writeFileSync(path.join(ext, "config.json"), JSON.stringify({ base: srv.base, key: KEY }));
const ctx = await chromium.launchPersistentContext(path.join(dir, "p"), { channel: "chromium", headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
try {
  await ctx.route("https://mail.google.com/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: '<div role="dialog"><input name="subjectbox" value="נושא"><div name="to"><span data-hovercard-id="a@example.com"></span></div><div contenteditable="true" role="textbox" id="ed">x</div><div role="button" class="aoO" id="send">שליחה</div></div>' }));
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const id = new URL(sw.url()).host;
  const admin = await ctx.newPage(); await admin.goto("chrome://extensions");
  await admin.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  const g = await ctx.newPage(); await g.goto("https://mail.google.com/mail/u/0/");
  await g.waitForTimeout(1000);
  for (let round = 1; round <= 2; round++) {
    if (round === 2) { mf.content_scripts = scripts; mf.version = "9.9.9"; save(); }
    await admin.evaluate((id) => chrome.developerPrivate.reload(id, { failQuietly: true }), id);
    await g.waitForTimeout(3000);
    await g.locator('.nikra-toggle[aria-pressed="true"]').waitFor({ timeout: 8000 });
    assert.equal(await g.locator(".nikra-toggle").count(), 1);
    await g.evaluate(() => { document.querySelector("#ed").textContent = "x"; });
    await g.click("#send");
    for (let i = 0; i < 40 && (await store.list(9)).length < round; i++) await g.waitForTimeout(100);
    assert.equal((await store.list(9)).length, round);
  }
  console.log("✓ עובד בלשונית פתוחה, גם אחרי עדכון");
} finally { await ctx.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
