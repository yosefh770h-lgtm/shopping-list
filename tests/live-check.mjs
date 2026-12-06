// 🩺 בדיקה של האתר החי (yamshopping.com) — לא של הקוד בתיקייה.
// רצה אוטומטית אחרי כל מיזוג ל-main (אחרי שהשרת משך את העדכון) וגם כל שעה.
// אם משהו נשבר באתר האמיתי — הריצה נכשלת ו-GitHub שולח מייל לבעלים, בלי לחכות שמשתמש יתלונן.
// הרצה ידנית: node live-check.mjs   ·   משתנים (לא חובה): SITE=כתובת · CHROMIUM=נתיב לכרומיום · EXPECT_MAIN=1 (לחכות שהשרת יעלה את הגרסה שבתיקייה)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = (process.env.SITE || 'https://www.yamshopping.com').replace(/\/$/, '');
const SB_URL = 'https://ygyfodxfbebnkwdcbjrp.supabase.co';
const SB_KEY = 'sb_publishable_ePRvA2OrDbBN3tbjbD3p-w_8maEwTCK'; // המפתח הציבורי שכבר נמצא בקוד האתר
const FUNCTIONS = ['ai-chat', 'auth-guard', 'email', 'pos', 'prices-sync', 'push'];
const here = path.dirname(fileURLToPath(import.meta.url));
const results = [];
const check = async (name, fn) => {
  try { const note = await fn(); results.push(['✅', name, note || '']); } catch (e) { results.push(['❌', name, String(e && e.message || e).slice(0, 300)]); }
};
const get = async (url, opt = {}) => {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
  try { return await fetch(url, { ...opt, signal: ctl.signal, headers: { 'user-agent': 'YamShopping-live-check', ...(opt.headers || {}) } }); } finally { clearTimeout(t); }
};
const assets = (html) => [...new Set([...html.matchAll(/(?:src|href)="(\/?(?:js|css|vendor)\/[^"]+)"/g)].map((m) => m[1].replace(/^\/?/, '/')))];

// 1) הדף הראשי עולה, והשרת כבר מגיש את הגרסה שבקוד (השרת מושך את main כל דקה)
let liveHtml = '';
await check('הדף הראשי עולה (200)', async () => {
  const want = process.env.EXPECT_MAIN ? assets(fs.readFileSync(path.join(here, '../shopping-list-site/index.html'), 'utf8')).filter((a) => a.includes('?v=')).sort().join('\n') : '';
  for (let i = 0; ; i++) {
    const r = await get(SITE + '/?live-check=' + Date.now());
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    liveHtml = await r.text();
    if (!want) return;
    const have = assets(liveHtml).filter((a) => a.includes('?v=')).sort().join('\n');
    if (have === want) return 'השרת מגיש את הגרסה של main';
    if (i >= 15) throw new Error('אחרי 8 דקות השרת עדיין מגיש גרסה ישנה — העדכון לא נמשך לשרת (sl-update?)');
    await new Promise((r) => setTimeout(r, 30000));
  }
});

// 2) כל קובץ js / css שהדף מבקש באמת קיים בשרת
await check('כל קבצי ה-js וה-css של הדף קיימים', async () => {
  const list = assets(liveHtml);
  if (list.length < 10) throw new Error('נמצאו רק ' + list.length + ' קבצים בדף — הדף שבור?');
  const bad = [];
  await Promise.all(list.map(async (a) => { const r = await get(SITE + a); if (r.status !== 200) bad.push(a + ' → ' + r.status); }));
  if (bad.length) throw new Error(bad.join(' · '));
  return list.length + ' קבצים';
});

// 3) שרת המחירים (Caddy → האוסף בשרת) עונה, והמחירים לא ישנים
await check('שרת המחירים עונה ומעודכן', async () => {
  const r = await get(SITE + '/api/prices/health');
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.ok || !(j.stores > 500)) throw new Error('תשובה לא תקינה: ' + JSON.stringify(j).slice(0, 120));
  const hours = (Date.now() / 1000 - j.updated) / 3600;
  if (hours > 14) throw new Error('המחירים לא התעדכנו ' + Math.round(hours) + ' שעות');
  return j.stores + ' סניפים · עודכן לפני ' + Math.round(hours * 10) / 10 + ' שעות';
});
await check('השוואת מחירים מחזירה חנויות', async () => {
  const r = await get(SITE + '/api/prices/compare?city=' + encodeURIComponent('בני ברק') + '&items=' + encodeURIComponent('חלב') + '&limit=5');
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.stores || !j.stores.length) throw new Error('אין חנויות בתשובה');
  return j.stores.length + ' חנויות';
});

// 4) המסד (Supabase) עונה למשתמש אורח — אותה קריאה שכל פתיחה של האתר עושה
await check('המסד עונה (הגדרות האתר)', async () => {
  const r = await get(SB_URL + '/rest/v1/site_config?select=key&limit=1', { headers: { apikey: SB_KEY } });
  if (r.status !== 200) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
});

// 5) כל פונקציות השרת עלו (פונקציה שלא נבנתה / קורסת בעלייה מחזירה 5xx כבר כאן)
for (const fn of FUNCTIONS) {
  await check('פונקציית שרת ' + fn + ' עולה', async () => {
    const r = await get(SB_URL + '/functions/v1/' + fn, { method: 'OPTIONS', headers: { origin: SITE, 'access-control-request-method': 'POST', apikey: SB_KEY } });
    if (r.status >= 500 || r.status === 404) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
  });
}

// 6) דפדפן אמיתי: האתר נפתח בלי שגיאות JavaScript, ואפשר להיכנס כאורח
await check('האתר נפתח בדפדפן בלי שגיאות, וכניסה כאורח עובדת', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const ctx = await browser.newContext({ locale: 'he-IL', viewport: { width: 412, height: 860 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/netfree|favicon|ERR_BLOCKED|net::ERR/i.test(m.text())) errs.push(m.text()); });
    await page.goto(SITE + '/?live-check=' + Date.now(), { waitUntil: 'load', timeout: 45000 });
    await page.locator('#btnGuest').click({ timeout: 20000 });
    await page.waitForFunction(() => !document.querySelector('#btnGuest') || document.querySelector('#btnGuest').offsetParent === null, null, { timeout: 20000 });
    await page.waitForTimeout(4000);
    if (errs.length) throw new Error(errs.slice(0, 4).join(' · '));
  } finally { await browser.close(); }
});

const bad = results.filter((r) => r[0] === '❌');
for (const r of results) console.log(r[0], r[1], r[2] ? '— ' + r[2] : '');
console.log(bad.length ? `\n❌ ${bad.length} בדיקות נכשלו באתר החי` : `\n✅ האתר החי תקין (${results.length} בדיקות)`);
process.exit(bad.length ? 1 : 0);
