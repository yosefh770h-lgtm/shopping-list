// בדיקות אוטומטיות לאתר — רצות לפני כל עדכון (GitHub Actions) וגם מקומית:
//   cd tests && npm install && node smoke.mjs
// האתר רץ במצב "בלי חיבור לענן" (השרת של Supabase חסום), ובמקומות שצריך נתונים — שרת מדומה.
// משתני סביבה (לא חובה): CHROMIUM=נתיב לכרומיום · CDN_DIR=תיקייה עם ספריות ה-CDN (כשאין אינטרנט) · BARCODE_Y4M=סרטון מצלמה מדומה עם ברקוד
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCRIPT_CSP, watchCsp } from './site-csp.mjs';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../shopping-list-site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', ...(p.endsWith('.html') ? { 'Content-Security-Policy': SCRIPT_CSP } : {}) }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = 'http://localhost:' + server.address().port + '/index.html';

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return; // ONLY=קהילה node smoke.mjs — רק בדיקות שהשם שלהן מכיל את המילה
  try { await fn(); results.push(['✅', name]); } catch (e) { results.push(['❌', name, process.env.DBG ? e.message + ' ' + (e.stack || '').split('\n').filter((l) => /smoke.mjs/.test(l)).slice(0, 2).join(' ') : e.message]); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

const launchArgs = process.env.BARCODE_Y4M ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + process.env.BARCODE_Y4M] : [];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: launchArgs });
const cspHits = watchCsp(browser);

// שרת מדומה: sb.from(טבלה) מחזיר את הנתונים שהוגדרו לטבלה
const STUB = `window.__stub=function(D){const mk=k=>{const c=new Proxy(function(){},{get(t,p){if(p==='then')return(res,rej)=>Promise.resolve({data:D[k]||[],error:null}).then(res,rej);if(p==='maybeSingle'||p==='single')return()=>mk(k+':one');return(...a)=>c;},apply(){return c;}});return c;};
  return{from:n=>mk(n),rpc:n=>mk('rpc:'+n),functions:{invoke:()=>Promise.resolve({data:{},error:null})},channel:()=>({on(){return this;},subscribe(){return this;}}),removeChannel(){},
  auth:{getSession:()=>Promise.resolve({data:{session:null}}),onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}};},signOut:()=>Promise.resolve({})},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})}};};`;

const OLD_WEBVIEW = `(function(){var A=Array.prototype;['at','findLast','findLastIndex','toSorted','toReversed','toSpliced','with'].forEach(function(k){try{delete A[k];}catch(e){}});
  try{delete String.prototype.at;delete String.prototype.isWellFormed;delete Object.hasOwn;delete Object.groupBy;delete window.structuredClone;delete AbortSignal.timeout;delete AbortSignal.any;delete Promise.withResolvers;delete Array.fromAsync;}catch(e){}})();`;
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, deviceScaleFactor: opts.scale || 1, locale: 'he-IL', permissions: opts.camera ? ['camera'] : [], userAgent: opts.userAgent });
  await ctx.route(/supabase\.(co|js)/, (r) => r.abort());
  await ctx.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  if (!opts.priceApi) await ctx.route(/\/api\/prices\//, (r) => r.abort());
  else await ctx.route(/\/api\/prices\//, opts.priceApi);
  if (process.env.CDN_DIR) {
    await ctx.route(/cdn\.jsdelivr\.net.*zxing.*index\.min\.js/, (r) => r.fulfill({ path: path.join(process.env.CDN_DIR, 'zxing.min.js'), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  }
  await ctx.addInitScript((st) => { if (!localStorage.getItem('yamh_app_v1')) localStorage.setItem('yamh_app_v1', JSON.stringify(st)); localStorage.setItem('yam_tour165', '1'); }, { user: { name: 'בודק', email: '', offline: true } });
  await ctx.addInitScript(STUB);
  // OLD_WEBVIEW=1 node smoke.mjs — כמו חלון האפליקציה בטלפון ישן (Qin 3 Ultra, כרום 91): בלי פונקציות שנוספו לדפדפן אחרי כרום 91
  if (process.env.OLD_WEBVIEW) await ctx.addInitScript(OLD_WEBVIEW);
  if (opts.init) await ctx.addInitScript(opts.init);
  if (opts.adblock) await ctx.addInitScript(() => { new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.id && /^yb(Side|Pop|Top)$/.test(n.id)) n.remove(); }))).observe(document, { childList: true, subtree: true }); });
  // zxDelay: קורא ה-QR נטען לאט (כמו בטלפון איטי / שרת בדיקות עמוס)
  if (opts.zxDelay) await ctx.route(/vendor\/zxing/, async (r) => { await new Promise((ok) => setTimeout(ok, opts.zxDelay)); r.continue(); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE); await page.waitForTimeout(2000);
  return { ctx, page, errors };
}

await test('האתר נטען בלי שגיאות', async () => {
  const { ctx, page, errors } = await newPage();
  assert(await page.evaluate(() => !!document.querySelector('#paneList')), 'אין רשימה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('חוסם פרסומות שמוחק את הפרסומות מהדף לא שובר את האתר', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1920, height: 1000 }, adblock: true });
  assert(await page.evaluate(() => !document.querySelector('#ybSide') && !!state && Array.isArray(state.recurring) && !!document.querySelector('#paneList')), 'האתר לא נטען');
  await page.evaluate(() => { hideAds(); renderSideAd(); renderBannerAd(); closeAdPop(); });
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('סידורים דרך יאמי + מלל ארוך לא בורח מהצ\'אט', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { openBot(); sendToBot('סידור: לעבור אצל התופרת, לשלוח אישור מחלה'); });
  await page.waitForTimeout(400);
  await page.evaluate(() => sendToBot('עשיתי תופרת')); await page.waitForTimeout(400);
  await page.evaluate(() => sendToBot('a'.repeat(120) + ' https://www.yamshopping.com/' + 'x'.repeat(80))); await page.waitForTimeout(700);
  const r = await page.evaluate(() => ({ e: state.errands.map((e) => e.t + (e.done ? '✓' : '')), sw: document.querySelector('#botMsgs').scrollWidth, cw: document.querySelector('#botMsgs').clientWidth }));
  assert(r.e.includes('לעבור אצל התופרת✓') && r.e.includes('לשלוח אישור מחלה'), 'סידורים: ' + r.e.join(','));
  assert(r.sw <= r.cw + 1, 'הצ\'אט רחב מהמסך: ' + r.sw + '>' + r.cw);
  // ✏️ עריכת תזכורת: הטקסט, המקום והתאריך
  await page.evaluate(() => { document.querySelector('#botSheet').classList.remove('open'); openErrands(false); });
  const id = await page.evaluate(() => state.errands.find((e) => e.t === 'לשלוח אישור מחלה').id);
  await page.click('[data-eedit="' + id + '"]'); await page.waitForSelector('#er17et');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/עריכת-תזכורת.png' });
  await page.fill('#er17et', 'לשלוח אישור מחלה לגן'); await page.fill('#er17ep', 'הגן של יוסי'); await page.press('#er17et', 'Enter');
  const ed = await page.evaluate((id) => { const e = state.errands.find((x) => x.id === id); return e.t + '|' + e.place; }, id);
  assert(ed === 'לשלוח אישור מחלה לגן|הגן של יוסי' && !(await page.locator('.er17edit').count()), 'עריכת תזכורת: ' + ed);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('יציאה מהחשבון: כל הניקויים רצים פעם אחת, ובלי אינטרנט עם שינויים שלא נשמרו אפשר לבטל', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    sb = window.__stub({}); authUser = { id: 'tester', email: 't@example.com' };
    const acts = []; logAct = (a) => acts.push(a);
    const fill = () => { state.stock = { חלב: 2 }; state.missingHome = ['לחם']; state.templates = [{ id: 1 }]; state.errands = [{ id: 'e1' }]; state.budget = { x: 1 }; state.homeMod = { a: 1 }; inbox = [{ id: 'n1' }]; };
    const out = {};
    // 1) בלי אינטרנט + שינויים שלא נשמרו + לוחצים "ביטול" — לא יוצאים ולא מוחקים כלום
    fill(); const realOff = isOffline, realConfirm = window.uiConfirm;
    isOffline = () => true; offPending = 1; window.uiConfirm = async () => false;
    await doLogout();
    out.cancelKept = !!authUser && state.stock.חלב === 2 && inbox.length === 1 && acts.length === 0;
    isOffline = realOff; offPending = 0; window.uiConfirm = realConfirm;
    // 2) יציאה רגילה
    await doLogout();
    out.loggedOut = authUser === null;
    out.cleared = JSON.stringify(state.stock) === '{}' && state.missingHome.length === 0 && state.templates.length === 0 && state.errands.length === 0 && JSON.stringify(state.homeMod) === '{}' && !!state.budget && !state.budget.x && inbox.length === 0;
    out.acts = acts.join(',');
    out.oneHookEach = typeof onLogout === 'function' && LOGOUT_HOOKS.guard.length === 1 && LOGOUT_HOOKS.reset.length === 5;
    return out;
  });
  assert(r.cancelKept, 'ביטול היציאה בלי אינטרנט בכל זאת ניקה/יצא');
  assert(r.loggedOut, 'לא יצא מהחשבון');
  assert(r.cleared, 'נשאר מידע של המשתמש אחרי יציאה');
  assert(r.acts === 'logout', 'רישום היציאה ביומן: ' + r.acts);
  assert(r.oneHookEach, 'מספר הניקויים הרשומים לא כצפוי');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('יאמי: ברכה/מילת מפתח בתוך בקשה אמיתית לא נבלעת בתשובה מוכנה — הבקשה וההיסטוריה מגיעות לבינה המלאכותית', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    const calls = [];
    sb = window.__stub({}); authUser = { id: 'tester', email: 't@example.com' }; aiOff = false;
    sb.functions.invoke = (n, o) => { calls.push(o && o.body); return Promise.resolve({ data: { text: 'AI#' + calls.length, actions: [] }, error: null }); };
    doLogout = async () => { window.__loggedOut = true; };
    state.bot = []; state.history = [{ ts: 1, items: [{ n: 'חלב' }] }];
    const ask = async (m) => { meSay(m); const mine = state.bot[state.bot.length - 1]; await botReply(m); return state.bot.slice(state.bot.lastIndexOf(mine) + 1).map((x) => x.txt).join(' ‖ '); };
    const out = {};
    out.pizza = await ask('מה קורה יש מצב שאת בודקת לי על פיצה טובה בבני ברק ליד מכון מור');
    out.again = await ask('תסתכל שוב על מה ששלחתי לך קודם');
    out.hist = (calls[1] && calls[1].messages || []).map((h) => h.role + ':' + h.content);
    for (const m of ['הטלפון התנתק מהוויפי מה לעשות', 'אל תמחקי את ההיסטוריה', 'איפה יש פיצה טובה בבני ברק', 'מה השעה שהפיצריה נסגרת', 'יש פיצריה טובה קרוב אליי?']) out[m] = await ask(m);
    out.howru = await ask('מה קורה?'); out.thanks = await ask('תודה רבה יאמי!'); out.add = await ask('חלב 2 ולחם');
    await new Promise((res) => setTimeout(res, 1100));
    out.loggedOut = !!window.__loggedOut; out.historyLeft = state.history.length; out.aiCalls = calls.length; out.list = curList().items.map((i) => i.n).join(',');
    return out;
  });
  assert(r.pizza === 'AI#1', 'הודעת הפיצה קיבלה: ' + r.pizza);
  assert(r.again === 'AI#2', 'ההמשך קיבל: ' + r.again);
  assert(r.hist.length === 3 && r.hist[0].includes('פיצה טובה בבני ברק') && r.hist[1] === 'assistant:AI#1' && r.hist[2].includes('ששלחתי לך קודם'), 'ההיסטוריה לבינה: ' + JSON.stringify(r.hist));
  for (const m of ['הטלפון התנתק מהוויפי מה לעשות', 'אל תמחקי את ההיסטוריה', 'איפה יש פיצה טובה בבני ברק', 'מה השעה שהפיצריה נסגרת', 'יש פיצריה טובה קרוב אליי?']) assert(/^AI#\d+$/.test(r[m]), '"' + m + '" קיבל: ' + r[m]);
  assert(!r.loggedOut, 'ההודעה "התנתק מהוויפי" ניתקה את המשתמש'); assert(r.historyLeft === 1, 'ההיסטוריה נמחקה');
  assert(!/^AI#/.test(r.howru) && !/^AI#/.test(r.thanks), 'ברכה/תודה לבד צריכות תשובה מקומית: ' + r.howru + ' / ' + r.thanks);
  assert(r.list.includes('חלב') && r.list.includes('לחם') && r.aiCalls === 7, 'הוספה רגילה: ' + r.list + ' · קריאות לבינה: ' + r.aiCalls);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('יאמי: תקלה בחיבור לבינה המלאכותית — הודעה כנה ולא תשובה מוכנה; תבנית רק כשהשם הוא עיקר ההודעה', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    sb = window.__stub({}); authUser = { id: 'tester', email: 't@example.com' }; aiOff = false; state.bot = [];
    const ask = async (m) => { meSay(m); const mine = state.bot[state.bot.length - 1]; await botReply(m); return state.bot.slice(state.bot.lastIndexOf(mine) + 1).map((x) => x.txt).join(' ‖ '); };
    const out = {};
    sb.functions.invoke = () => Promise.reject(new TypeError('Failed to fetch'));
    out.net = await ask('איפה יש פיצה טובה בבני ברק');
    sb.functions.invoke = () => Promise.resolve({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { status: 429, json: async () => ({ text: 'הגענו למכסת השאלות החינמית לרגע זה 😅 נסו שוב בעוד דקה.' }) } } });
    out.quota = await ask('איפה יש פיצה טובה בבני ברק');
    sb.functions.invoke = () => Promise.resolve({ data: { text: 'AI', actions: [] }, error: null });
    curList().items = [{ id: 'x1', n: 'פחמים', c: 'אחר', e: '🛒', q: '', done: false, ts: 1 }]; saveTemplate('מנגל', curList().items); curList().items = [];
    out.notTpl = await ask('מה קונים למנגל ברשימה של השכנים'); out.notTplList = curList().items.map((i) => i.n).join(',');
    out.tpl = await ask('תבנית מנגל');
    return out;
  });
  assert(/תקלה בחיבור/.test(r.net), 'שגיאת רשת: ' + r.net);
  assert(/מכסת השאלות/.test(r.quota), 'הודעת השרת (429): ' + r.quota);
  assert(r.notTpl === 'AI' && !r.notTplList, 'שאלה שמזכירה את שם התבנית הפעילה אותה: ' + r.notTpl + ' / ' + r.notTplList);
  assert(/תבנית/.test(r.tpl), '"תבנית מנגל" לא הפעיל את התבנית: ' + r.tpl);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('הפעמון: הצעה שנמחקה לא חוזרת אחרי רענון, ובלי נקודה קבועה', async () => {
  const { ctx, page } = await newPage();
  await page.evaluate(() => { prefs.notify = true; savePrefs(); notifySugg('sugg:t', '💡', ['חלב'], 'list'); openNotif(); });
  await page.waitForTimeout(1400);
  await page.evaluate(() => document.querySelector('#nClear').click());
  await page.reload(); await page.waitForTimeout(1800);
  const r = await page.evaluate(() => { notifySugg('sugg:t', '💡', ['חלב'], 'list'); const b = document.querySelector('#btnBell'); return { badge: !document.querySelector('#bellBadge').hidden, dot: getComputedStyle(b, '::after').display }; });
  assert(!r.badge, 'ההצעה חזרה'); assert(r.dot === 'none', 'יש נקודה על הפעמון');
  await ctx.close();
});

await test('חישובי מבצע מדויקים', async () => {
  const { ctx, page } = await newPage();
  const r = await page.evaluate(() => {
    const t = (o, q) => { const c = dealCost(Object.assign({ is_deal: true, currency: 'ILS' }, o), q); return [c.cost, c.regular, c.save]; };
    return { nforx: t({ price: 4.9, regular_price: 4.9, deal_text: '3 ב-10' }, 3), partial: t({ price: 4.9, regular_price: 4.9, deal_text: '3 ב-10' }, 4),
      oneone: t({ price: 12.9, deal_text: '1+1' }, 2), half: t({ price: 10, deal_text: 'השני בחצי מחיר' }, 2), pct: t({ price: 8, deal_text: '20% הנחה' }, 1),
      expired: t({ price: 9.9, regular_price: 14.9, deal_text: 'מבצע', valid_until: '2000-01-01' }, 1) };
  });
  const eq = (a, b, m) => assert(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a));
  eq(r.nforx, [10, 14.7, 4.7], '3 ב-10'); eq(r.partial, [14.9, 19.6, 4.7], '4 יחידות ב-3 ב-10'); eq(r.oneone, [12.9, 25.8, 12.9], '1+1');
  eq(r.half, [15, 20, 5], 'השני בחצי'); eq(r.pct, [8, 10, 2], '20%'); eq(r.expired, [14.9, 14.9, 0], 'מבצע שפג');
  await ctx.close();
});

const DATA = {
  clothing_shops: [{ id: '11111111-1111-1111-1111-111111111111', name: 'חנות בדיקה', gender: 'men', subs: ['suits'], wedding: true, city: 'בני ברק', address: 'רבי עקיבא 1', phone: '', website: '', about: '', status: 'approved', featured: true }],
  store_recs: [{ id: '22222222-2222-2222-2222-222222222222', section: 'men', sub: 'suits', kind: 'store', shop: 'חנות בדיקה', city: 'בני ברק', body: 'מצוין', stars: 5, by_name: 'א', status: 'approved', created_at: new Date().toISOString() }],
  activity_log: [{ user_id: 'u1', name: 'א', action: 'errand_add', detail: 'דואר', created_at: new Date().toISOString() }],
};

await test('ביגוד וחתונה: נשים, גברים, חתונה — בלי הלבשה תחתונה', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; setTab('stores'); storesView = 'clothing'; cl18.shops = null; renderStores(); }, DATA);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const txt = () => document.querySelector('#paneStores').textContent;
    const w = txt(); cl18.g = 'men'; cl18.sub = 'suits'; renderStores(); const m = txt(); cl18.g = 'wedding'; renderStores(); const wd = txt();
    return { w, m, wd, cats: subsOf18('women').concat(subsOf18('men')).map((x) => x[2]).join(',') };
  });
  assert(r.w.includes('שמלות') && r.w.includes('חסרה קטגוריה'), 'נשים');
  assert(r.m.includes('חנות בדיקה') && r.m.includes('האתר ממליץ') && r.m.includes('לא נכון'), 'גברים/חליפות');
  assert(r.wd.includes('חליפת חתונה') && r.wd.includes('מה לעשות ולאן ללכת'), 'חתונה');
  assert(!/תחתונ/.test(r.cats) && !/תחתונ/.test(r.wd), 'יש הלבשה תחתונה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('בק אופיס: תפריט בקבוצות, כל הלשוניות החדשות נפתחות', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; }, DATA);
  for (const v of ['dash', 'pending', 'activity', 'clothing', 'errors', 'setup', 'stores', 'staff', 'updates', 'sources', 'security']) {
    await page.evaluate((v) => openBO(v), v); await page.waitForTimeout(700);
    const t = await page.evaluate(() => document.querySelector('#boMain').textContent);
    assert(t.length > 20 && !/טוען\.\.\.$/.test(t.trim()), 'הלשונית ' + v + ' ריקה');
  }
  // כפתור הפעלה/כיבוי של אימות המייל בהרשמה
  const sec = await page.evaluate(() => document.querySelector('#boMain').textContent.includes('אימות מייל בהרשמה') && !!document.querySelector('#scVerify'));
  assert(sec, 'אין כפתור לאימות מייל בבק אופיס');
  await page.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/8-bo-security.png' : '/dev/null', clip: { x: 0, y: 0, width: 1366, height: 820 } }).catch(() => {});
  const r = await page.evaluate(() => ({ groups: document.querySelectorAll('#boNav .bogrp').length, sql: !!document.getElementById('setupSql') }));
  assert(r.groups >= 5, 'קבוצות בתפריט: ' + r.groups);
  assert(r.sql, 'קוד ה-SQL לא נטען לבק אופיס');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👀 מה אנשים עושים: כניסות (גם אורחים), מחוברים עכשיו ופעולות — במסך אחד ובקבוצה משלו', async () => {
  for (const [vp, dark, nm] of [[{ width: 1366, height: 900 }, false, 'מחשב'], [{ width: 390, height: 844 }, false, 'טלפון'], [{ width: 390, height: 844 }, true, 'טלפון-כהה']]) {
    const { ctx, page, errors } = await newPage({ viewport: vp, scale: process.env.SHOTS ? 2 : 1 });
    const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString();
    const D = {
      'rpc:staff_visits_page': [
        { kind: 'visit', at: iso(3), user_id: 'u1', name: 'משתמש א', src: 'direct', landing: '', referrer: '', device: 'אפליקציה APK · טלפון · Android' },
        { kind: 'visit', at: iso(6), user_id: null, src: 'whatsapp', landing: '', referrer: '', device: 'אתר · טלפון · Android · Chrome ·(L)' },
        { kind: 'visit', at: iso(8), user_id: null, src: 'google', landing: '', referrer: '', device: 'אתר · טלפון · iOS · Safari ·(G)' },
        { kind: 'signup', at: iso(12), user_id: 'u2', name: 'משתמש ב', src: 'whatsapp', landing: '', referrer: '', device: 'אתר · מחשב · Windows · Chrome' }],
      activity_log: [
        { user_id: 'u1', name: 'משתמש א', action: 'check_item', detail: 'חלב · רשימה ראשית', created_at: iso(2) },
        { user_id: 'u1', name: 'משתמש א', action: 'errand_add', detail: 'דואר', created_at: iso(4) },
        { user_id: 's1', name: 'צוות', action: 'bo_view', detail: 'users', created_at: iso(5) },
        { user_id: 'u2', name: 'משתמש ב', action: 'share', detail: 'whatsapp · רשימה', created_at: iso(10) }],
      profiles: [{ id: 'u1', name: 'משתמש א', last_seen: iso(1) }] };
    await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; if (document.body.classList) document.body.classList.toggle('dark', false); openBO('activity'); }, D);
    if (dark) await page.evaluate(() => document.body.classList.add('dark'));
    await page.waitForSelector('#actl18 .tl18', { timeout: 8000 });
    const r = await page.evaluate(() => {
      const grp = [...document.querySelectorAll('#boNav .bogrp')].find((g) => g.querySelector('[data-s="activity"]'));
      return { txt: document.querySelector('#boMain').textContent, grp: grp ? grp.querySelector('.bogh').textContent : '', inGrp: grp ? [...grp.querySelectorAll('button[data-s]')].map((b) => b.dataset.s) : [], btn: document.querySelector('#boNav [data-s="activity"]').textContent };
    });
    assert(r.grp.includes('מה אנשים עושים') && r.btn.includes('מה אנשים עושים'), 'הקבוצה בתפריט: ' + r.grp + ' / ' + r.btn);
    assert(r.inGrp.includes('guests') && r.inGrp.indexOf('guests') === r.inGrp.indexOf('activity') + 1, 'מבקרים לא בקבוצה: ' + r.inGrp.join(','));
    assert(r.txt.includes('נכנס/ה לאתר') && r.txt.includes('הצטרף/ה לאתר') && r.txt.includes('אורח/ת נכנס/ה בלי חשבון') && r.txt.includes('הגיע/ה לעמוד הכניסה ולא נכנס/ה'), 'כניסות לא מוצגות');
    assert(r.txt.includes('סימן/ה שנקנה') && r.txt.includes('שיתף/ה') && r.txt.includes('עכשיו באתר') && r.txt.includes('מחוברים עכשיו'), 'פעולות/מחוברים חסרים');
    assert(!r.txt.includes('bo_view') && !/(\(L\)|\(G\))/.test(r.txt), 'דברים פנימיים מוצגים');
    // לחיצה על "אורחים" מסננת את ציר הזמן לכניסות בלבד
    await page.click('[data-ag="visit"]'); await page.waitForTimeout(150);
    const tl = await page.locator('#actl18').textContent();
    assert(tl.includes('אורח/ת') && !tl.includes('סימן/ה שנקנה'), 'סינון כניסות');
    await page.click('[data-ag=""]');
    if (process.env.SHOTS) { await page.evaluate(() => { document.querySelector('#boMain').scrollTop = 0; window.scrollTo(0, 0); }); await page.screenshot({ path: process.env.SHOTS + '/מה-אנשים-עושים-' + nm + '.png', fullPage: false }); }
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('שיתוף בבועה (וואטסאפ, ג׳ימייל, מייל, SMS, העתקה) + קישור שפותח את מה ששותף', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; }, DATA);
  const r = await page.evaluate(async () => {
    sharePriceReport('חלב 3%', 'רמי לוי', 'בני ברק', '5.90 ₪');
    const nets = [...document.querySelectorAll('#shpop18 [data-net]')].map((b) => b.dataset.net);
    let href = ''; const op = window.open; window.open = (u) => { href = u; return {}; };
    document.querySelector('#shpop18 [data-net="wa"]').click(); const prev = decodeURIComponent(href);
    await loadCl18(true); share18('wed|groom'); document.querySelector('#shpop18 [data-net="wa"]').click(); const wed = decodeURIComponent(href); window.open = op;
    return { nets, prev, wed, open: !!document.getElementById('shpop18') };
  });
  for (const n of ['wa', 'gm', 'em', 'sms', 'copy']) assert(r.nets.includes(n), 'חסר ' + n);
  for (const n of ['tg', 'fb', 'x']) assert(!r.nets.includes(n), 'לא אמור להיות ' + n);
  assert(!r.open, 'הבועה לא נסגרה אחרי השיתוף');
  assert(r.prev.includes('חלב 3%') && r.prev.includes('#p=') , 'תוכן השיתוף: ' + r.prev);
  assert(r.wed.includes('חליפת חתונה') && r.wed.includes('#cloth=wedding/groom'), 'שיתוף רשימת חתונה');
  await page.evaluate(() => { location.hash = '#cloth=men/suits'; }); await page.waitForTimeout(600);
  const t = await page.evaluate(() => ({ tab: storesView, g: cl18.g, sub: cl18.sub }));
  assert(t.tab === 'clothing' && t.g === 'men' && t.sub === 'suits', 'הקישור לא פתח: ' + JSON.stringify(t));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('בשיתוף אין "הקוד שלי"', async () => {
  const { ctx, page } = await newPage();
  const h = await page.evaluate(() => { const b = document.querySelector('#cloudBtn'); return !b || b.hidden; });
  assert(h, 'הכפתור עם הקוד מוצג');
  await ctx.close();
});

await test('נגישות (ת״י 5568 / WCAG AA): בלי הפרות במסכים הראשיים, ברגיל ובמצב כהה', async () => {
  const axePath = process.env.AXE_PATH || createRequire(import.meta.url).resolve('axe-core/axe.min.js');
  const axeSrc = fs.readFileSync(axePath, 'utf8'); const bad = [];
  for (const dark of [false, true]) {
    const { ctx, page } = await newPage();
    await page.evaluate(axeSrc); // evaluate ולא addScriptTag: תג script עם קוד בפנים נחסם ב-CSP של האתר
    await page.evaluate((dark) => { [['חלב', '2'], ['לחם', '']].forEach(([n, q]) => addItem(n, q)); errAdd('לעבור בדואר'); if (dark) { state.dark = true; document.body.classList.add('dark'); } }, dark);
    for (const [name, prep] of [['list', () => setTab('list')], ['home', () => setTab('home')], ['prices', () => setTab('prices')], ['stores', () => setTab('stores')], ['bot', () => { setTab('list'); openBot(); sendToBot('שלום'); }], ['errands', () => { document.querySelector('#botSheet').classList.remove('open'); openErrands(false); }]]) {
      await page.evaluate(prep); await page.waitForTimeout(500);
      const v = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((x) => x.id + '×' + x.nodes.length + ' ' + (x.nodes[0] && x.nodes[0].target.join(' '))));
      if (v.length) bad.push((dark ? 'כהה/' : '') + name + ': ' + v.join(' | '));
    }
    await ctx.close();
  }
  assert(!bad.length, bad.join('\n'));
});

await test('קטגוריית שימורים + דיווחי מחיר: לפי קטגוריות, וכל המחירים הקודמים של מוצר', async () => {
  const { ctx, page, errors } = await newPage();
  const cats = await page.evaluate(() => ({ has: CATS.includes('שימורים'), after: CATS.indexOf('שימורים') === CATS.indexOf('רטבים וממרחים') + 1, e: CATE['שימורים'],
    tuna: resolveCat('טונה'), corn: resolveCat('תירס בקופסה'), olives: resolveCat('זיתים'), pickles: resolveCat('מלפפונים חמוצים'), paste: resolveCat('רסק עגבניות'),
    oil: resolveCat('שמן זית'), cornOil: resolveCat('שמן תירס'), frozenPeas: resolveCat('אפונה קפואה'), hummus: resolveCat('חומוס'), salmon: resolveCat('סלמון') }));
  assert(cats.has && cats.after && cats.e === '🥫', 'אין קטגוריית שימורים: ' + JSON.stringify(cats));
  for (const k of ['tuna', 'corn', 'olives', 'pickles', 'paste']) assert(cats[k] === 'שימורים', k + ' → ' + cats[k]);
  assert(cats.oil === 'רטבים וממרחים' && cats.cornOil === 'רטבים וממרחים' && cats.hummus === 'רטבים וממרחים' && cats.frozenPeas !== 'שימורים' && cats.salmon === 'דגים', 'סיווג שגוי: ' + JSON.stringify(cats));
  const day = 86400000, now = Date.now(), iso = (d) => new Date(now - d * day).toISOString();
  const row = (id, product, chain, price, d, x = {}) => Object.assign({ id, product, product_key: product, chain, branch: 'בני ברק', price, currency: 'ILS', confirms: 0, wrong: 0, created_at: iso(d), by_id: 'u' + id, by_name: 'מדווח ' + id, status: 'approved' }, x);
  const D = { prices: [row('t1', 'טונה', 'רמי לוי', 5.9, 0), row('t2', 'טונה', 'רמי לוי', 6.5, 3), row('t3', 'טונה', 'רמי לוי', 7.1, 20), row('t4', 'טונה', 'אושר עד', 6.2, 1), row('t5', 'טונה', 'רמי לוי', 6.9, 2, { status: 'pending', by_id: 'me' }),
    row('m1', 'חלב', 'רמי לוי', 6.1, 0), row('m2', 'חלב', 'אושר עד', 5.8, 4), row('x1', 'משהו מוזר', 'אושר עד', 3, 1)] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; setTab('prices'); }, D);
  await page.waitForTimeout(700);
  const lat = await page.evaluate(() => [...document.querySelectorAll('#latestReports details.lat23')].map((d) => [d.dataset.lcat, d.querySelectorAll('.price-row[data-pid]').length, d.querySelector('summary').textContent]));
  const latCats = lat.map((x) => x[0]);
  assert(latCats.includes('שימורים') && latCats.includes('מוצרי חלב') && latCats.includes('אחר'), 'דיווחים אחרונים לא מחולקים לקטגוריות: ' + JSON.stringify(lat));
  assert(latCats.indexOf('מוצרי חלב') < latCats.indexOf('שימורים') && latCats.indexOf('שימורים') < latCats.indexOf('אחר'), 'סדר קטגוריות: ' + latCats.join(','));
  const can = lat.find((x) => x[0] === 'שימורים'); assert(can[1] === 5 && /\(5\)/.test(can[2]), 'ספירה בשימורים: ' + JSON.stringify(can));
  // קיפול קטגוריה נשמר אחרי רינדור מחדש
  await page.evaluate(() => { document.querySelector('#latestReports details.lat23[data-lcat="מוצרי חלב"]').open = false; });
  await page.waitForTimeout(100);
  await page.evaluate(() => { document.querySelector('#latestReports').innerHTML = latestHtml(); });
  assert(await page.evaluate(() => !document.querySelector('#latestReports details.lat23[data-lcat="מוצרי חלב"]').open), 'הקיפול לא נשמר');
  // 📜 בדיווח → חיפוש המוצר ופתיחת כל ההיסטוריה שלו
  await page.click('#latestReports [data-hist23="טונה"]');
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const sec = [...document.querySelectorAll('#priceResults details.catsec')].map((d) => d.querySelector('summary').textContent);
    const g = [...document.querySelectorAll('#priceResults .grp')].find((x) => /טונה/.test(x.querySelector('h3').textContent));
    const h = g && g.querySelector('details.phist23');
    return { q: document.querySelector('#priceSearchInput').value, sec, main: g ? g.querySelectorAll(':scope > .price-row').length : -1, open: !!(h && h.open), hist: h ? [...h.querySelectorAll('.phrow23')].map((x) => x.textContent) : [] };
  });
  assert(r.q === 'טונה', 'החיפוש לא עודכן: ' + r.q);
  assert(r.sec.some((t) => /שימורים/.test(t)), 'תוצאות החיפוש לא לפי קטגוריות: ' + r.sec.join(' | '));
  assert(r.main === 2, 'צריך מחיר עדכני אחד לכל חנות (2), יש ' + r.main);
  assert(r.open && r.hist.length === 5, 'היסטוריה: ' + JSON.stringify(r.hist));
  assert(/7\.10|7\.1/.test(r.hist[r.hist.length - 1]) && /5\.90|5\.9/.test(r.hist[0]), 'ההיסטוריה לא מהחדש לישן: ' + r.hist.join(' | '));
  assert(r.hist.some((t) => /ממתין לאישור/.test(t)) && r.hist.every((t) => !/חלב/.test(t)), 'סטטוס / סינון מוצר בהיסטוריה: ' + r.hist.join(' | '));
  await page.evaluate(fs.readFileSync(process.env.AXE_PATH || createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'));
  for (const dark of [false, true]) {
    const v = await page.evaluate(async (dark) => { document.body.classList.toggle('dark', dark); return (await axe.run('#panePrices', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((x) => x.id + '×' + x.nodes.length + ' ' + (x.nodes[0] && x.nodes[0].target.join(' '))); }, dark);
    assert(!v.length, 'נגישות' + (dark ? ' (כהה)' : '') + ': ' + v.join(' | '));
  }
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('קרדיט למדווחים: שם המדווח מוסתר כברירת מחדל, מוצג עם ההגדרה הכללית / לפריט, והמנהל תמיד רואה ומחליף', async () => {
  const { ctx, page, errors } = await newPage();
  const SH = process.env.SHOTS || '';
  const iso = new Date(Date.now() - 3600000).toISOString();
  const pr = (id, product, chain, price, by) => ({ id, product, product_key: product, chain, branch: 'בני ברק', price, currency: 'ILS', confirms: 2, wrong: 0, created_at: iso, by_id: by, status: 'approved' });
  const D = {
    prices: [pr('c1', 'חלב 3%', 'רמי לוי', 6.2, 'u1'), pr('c2', 'לחם אחיד', 'אושר עד', 7.5, 'u2'), pr('c3', 'ביצים L', 'שופרסל', 13.9, 'u3')],
    // מה שהשרת מחזיר (כאן — גם שמות של פריטים מוסתרים, כדי לבדוק שגם הדפדפן לא מציג אותם)
    'rpc:credit_names': { c1: { n: 'משה כהן', e: 'moshe@example.com', u: 'u1' }, c2: { n: 'רחל לוי', s: true, e: 'rachel@example.com', u: 'u2' }, c3: { n: 'דוד', s: false, e: 'david@example.com', u: 'u3' } },
  };
  const names = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#latestReports .price-row[data-pid]')].map((r) => [r.dataset.pid, (r.querySelector('.cr23') || {}).textContent || ''])));
  await page.evaluate((D) => {
    sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; myRole = null; applyAdminUi();
    window.__upd = []; const from = sb.from;
    sb.from = (n) => { const c = from(n); return new Proxy(c, { get(t, p) { if (p === 'update' || p === 'upsert') return (v) => { window.__upd.push([n, p, v]); return c; }; return t[p]; } }); };
    applyConfig('credits', { prices: false }); setTab('prices');
  }, D);
  await page.waitForTimeout(900);
  // 1. ברירת מחדל: משתמש רגיל לא רואה; פריט שהמנהל סימן "הצג" — כן
  let n = await names();
  assert(n.c1 === '' && n.c3 === '', 'שם מוצג למרות ברירת המחדל: ' + JSON.stringify(n));
  assert(/דווח ע״י רחל לוי/.test(n.c2), 'פריט עם "הצג שם" לא מציג: ' + JSON.stringify(n));
  assert(!/moshe@|david@/.test(await page.evaluate(() => document.body.innerText)), 'מייל של מדווח מוצג למשתמש רגיל');
  if (SH) await page.screenshot({ path: SH + '/3-price-regular-user-hidden.png' });
  // 2. ההגדרה הכללית "הצג תמיד": מוצג — חוץ מפריט שהמנהל הסתיר
  await page.evaluate(() => applyConfig('credits', { prices: true }));
  await page.waitForTimeout(150);
  n = await names();
  assert(/דווח ע״י משה כהן/.test(n.c1) && /רחל לוי/.test(n.c2) && n.c3 === '', 'הגדרה כללית: ' + JSON.stringify(n));
  // 3. המנהל: רואה את כל השמות + מייל, וכפתור לכל פריט שמחליף ברירת מחדל → הצג → הסתר
  // בעלים: רק סימון yam_owner ב-app_metadata (לא ב-user_metadata שהמשתמש יכול לשנות, לא בלי אימות מייל, ולא לפי מייל — גם לא המייל של העסק)
  const own = await page.evaluate(() => {
    const t = (u) => { authUser = u; return isOwner(); };
    const r = [t({ id: 'a', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }),
      t({ id: 'b', email: 'b@x.com', email_confirmed_at: 'x', user_metadata: { yam_owner: true } }),
      t({ id: 'c', email: 'c@x.com', email_confirmed_at: null, app_metadata: { yam_owner: true } }),
      t({ id: 'd', email: 'd@x.com', email_confirmed_at: 'x' }),
      t({ id: 'e', email: 'yamshopping2026@gmail.com', email_confirmed_at: 'x' })];
    authUser = null; return r;
  });
  assert(JSON.stringify(own) === '[true,false,false,false,false]', 'זיהוי בעלים לפי סימון בחשבון: ' + JSON.stringify(own));
  await page.evaluate(() => { applyConfig('credits', { prices: false }); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; applyAdminUi(); });
  await page.waitForTimeout(500);
  n = await names();
  const mail = await page.evaluate(() => (document.querySelector('#latestReports [data-crn="prices|c1"] .cr23n') || {}).title || '');
  assert(/משה כהן/.test(n.c1) && /moshe@example.com/.test(mail) && /דוד/.test(n.c3), 'המנהל לא רואה את השמות: ' + JSON.stringify(n) + ' ' + mail);
  const btn = () => page.evaluate(() => { const b = document.querySelector('#latestReports [data-cr23b="prices|c1"]'); return b ? b.textContent : null; });
  assert(/ברירת מחדל/.test(await btn() || ''), 'אין כפתור למנהל: ' + await btn());
  if (SH) await page.screenshot({ path: SH + '/2-price-admin-name-and-button.png' });
  await page.click('#latestReports [data-cr23b="prices|c1"]'); await page.waitForTimeout(200);
  assert(/הצג שם/.test(await btn() || ''), 'הכפתור לא התחלף ל"הצג שם": ' + await btn());
  await page.click('#latestReports [data-cr23b="prices|c1"]'); await page.waitForTimeout(200);
  assert(/הסתר שם/.test(await btn() || ''), 'הכפתור לא התחלף ל"הסתר שם": ' + await btn());
  await page.click('#latestReports [data-cr23b="prices|c1"]'); await page.waitForTimeout(200);
  const upd = await page.evaluate(() => window.__upd.filter((x) => x[0] === 'prices').map((x) => x[2].show_author));
  assert(JSON.stringify(upd) === '[true,false,null]', 'עדכוני show_author: ' + JSON.stringify(upd));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('קרדיט למדווחים: כרטיס המתגים בבק אופיס שומר את ההגדרה', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  await page.evaluate(() => {
    sb = __stub({ 'site_config:one': { value: { prices: false, reviews: true } } }); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } };
    window.__upd = []; const from = sb.from;
    sb.from = (n) => { const c = from(n); return new Proxy(c, { get(t, p) { if (p === 'upsert') return (v) => { window.__upd.push([n, v]); return c; }; return t[p]; } }); };
    openBO('credits');
  });
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => ({ n: document.querySelectorAll('#cr23card [data-crk]').length, rec: document.querySelector('#cr23_reviews').checked, pr: document.querySelector('#cr23_prices').checked, nav: !!document.querySelector('#boNav [data-s="credits"]') }));
  assert(r.n === 3 && r.rec && !r.pr && r.nav, 'כרטיס המתגים: ' + JSON.stringify(r));
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/1-backoffice-credits-switches.png' });
  await page.click('#cr23_prices'); await page.waitForTimeout(300);
  const u = await page.evaluate(() => window.__upd.find((x) => x[0] === 'site_config'));
  assert(u && u[1].key === 'credits' && u[1].value.prices === true && u[1].value.reviews === true && u[1].value.clothing === false, 'השמירה: ' + JSON.stringify(u));
  assert(await page.evaluate(() => credCfg23.prices === true), 'ההגדרה לא הוחלה באתר');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔁 פריטים קבועים: "3 חלב מדי יומיים" מוסיף "חלב" ×3 (לא את המשפט) + כלל; המנוע מוסיף פעם אחת, לא מכפיל ומתזמן את הבא', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    state.recurring = []; curList().items = []; state.bot = [];
    const ask = async (m) => { meSay(m); const mine = state.bot[state.bot.length - 1]; await botReply(m); return state.bot.slice(state.bot.lastIndexOf(mine) + 1).map((x) => x.txt).join(' ‖ '); };
    const reply = await ask('תכניס לרשימה 3 חלב מדי יומיים');
    const items1 = curList().items.map((i) => i.n + '×' + i.q);
    const rule = state.recurring[0];
    const day = 864e5, nextOk = rule.every === 2 && rule.next > Date.now() && rule.next - Date.now() <= 2 * day + 3600e3;
    /* הגיע הזמן אבל הפריט עדיין ברשימה ולא סומן — לא מכפילים */
    rule.next = Date.now() - 1000; const a1 = rc24Run(); const n1 = curList().items.length; const next1 = rule.next;
    /* נקנה (סומן) — והאתר היה סגור 3 תקופות: מוסיפים פעם אחת בלבד */
    curList().items.forEach((i) => { i.done = true; }); rule.next = Date.now() - 6 * day;
    const a2 = rc24Run(); const a3 = rc24Run();
    const open = curList().items.filter((i) => !i.done).map((i) => i.n + '×' + i.q);
    /* סנכרון: נתונים פגומים מהענן מנוקים */
    applyRemote({ recurring: [null, 5, { id: 'x<y', n: '<b>', every: 'z' }, { id: 'ok1', n: 'לחם', q: '2', every: 9999 }, { id: 'ok2', n: 'ביצים', days: [1, 9, 'a'], ts: 1 }] }, false);
    const cleaned = state.recurring.map((x) => x.n + '/' + (x.every || '') + '/' + (x.days || []).join(''));
    /* שאלה כשלא בטוחה + כפתורים */
    const q = await ask('תוסיפי שמן כי נגמר לנו אתמול'); const chips = (state.bot[state.bot.length - 1].chips || []).map((c) => c.l).join('|');
    renderBot(); const chipBtns = document.querySelectorAll('#botMsgs [data-qr24]').length;
    const yes = await ask('כן');
    const stop = await ask('תפסיקי להוסיף חלב');
    openRc24(); const sheetRows = document.querySelectorAll('#rc24rows [data-rc]').length;
    return { reply, items1, nextOk, a1, n1, same: next1 > Date.now(), a2, a3, open, nextAfter: rule.next > Date.now(), cleaned, q, chips, chipBtns, yes, stop, left: state.recurring.filter((x) => !x.del).map((x) => x.n).join(','), sheetRows, list: curList().items.map((i) => i.n).join(',') };
  });
  assert(r.items1.join() === 'חלב×3', 'נוסף: ' + r.items1.join());
  assert(/הוספתי 3 חלב לרשימה, ואוסיף שוב אוטומטית כל יומיים \(הבא: /.test(r.reply), 'תשובה: ' + r.reply);
  assert(r.nextOk, 'הבא לא בעוד יומיים');
  assert(r.a1 === 0 && r.n1 === 1 && r.same, 'כפילות כשהפריט כבר ברשימה: ' + JSON.stringify(r));
  assert(r.a2 === 1 && r.a3 === 0 && r.open.join() === 'חלב×3' && r.nextAfter, 'המנוע: ' + JSON.stringify(r));
  assert(r.cleaned.includes('ביצים//1') && !r.cleaned.some((x) => x.includes('<')) && !r.cleaned.some((x) => x.startsWith('לחם')), 'ניקוי: ' + r.cleaned.join(' '));
  assert(/רצית שאוסיף "שמן"/.test(r.q) && /כן/.test(r.chips) && r.chipBtns === 2, 'שאלת הבהרה: ' + r.q + ' ' + r.chips + ' ' + r.chipBtns);
  assert(r.list.includes('שמן') && !r.list.includes('נגמר'), 'אחרי "כן": ' + r.list);
  assert(/הפסקתי להוסיף חלב/.test(r.stop) && !r.left.includes('חלב'), 'הפסקה: ' + r.stop + ' / ' + r.left);
  assert(r.sheetRows === 1, 'חלון הפריטים הקבועים: ' + r.sheetRows);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔁 פריטים קבועים — גילוי: יאמי מציעה פעם אחת על מוצר שחוזר, "לא תודה" נזכר, כפתור בעריכת מוצר וכפתור "🔁 פריט קבוע"', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms)); const D = 864e5, now = Date.now();
    state.recurring = []; state.rcSug = {}; curList().items = []; state.bot = [];
    state.history = [{ ts: now - 8 * D, items: [{ n: 'חלב' }, { n: 'ביצים' }] }, { ts: now - 4 * D, items: [{ n: 'חלב' }, { n: 'ביצים' }] }];
    const sugs = () => state.bot.filter((m) => /^💡 שמתי לב/.test(m.txt)).length;
    const ask = async (m) => { meSay(m); const mine = state.bot[state.bot.length - 1]; await botReply(m); return state.bot.slice(state.bot.lastIndexOf(mine) + 1).map((x) => x.txt).join(' ‖ '); };
    /* יאמי סגורה: בועה קטנה, וההצעה מחכה עד שפותחים */
    addItem('חלב'); const nudge = !document.querySelector('#botNudge').hidden && document.querySelector('#botNudgeTxt').textContent;
    addItem('ביצים'); /* אותו יום — לא עוד הצעה */
    openBot(); await wait(500); const last = state.bot[state.bot.length - 1];
    const sug = last.txt, chips = (last.chips || []).map((c) => c.l).join('|'); const chipBtns = document.querySelectorAll('#botMsgs [data-qr24]').length; const n1 = sugs();
    const yes = await ask('כן, כל 4 ימים'); const rule = rc24Live().find((x) => x.n === 'חלב');
    /* יום אחר: ביצים, יאמי פתוחה → "לא תודה" נזכר */
    state.rcSug.day = ''; curList().items = curList().items.filter((i) => i.n !== 'ביצים'); state.rcSug.asked = {};
    addItem('ביצים'); await wait(600); const n2 = sugs(); const no = await ask('לא תודה');
    state.rcSug.day = ''; curList().items = curList().items.filter((i) => i.n !== 'ביצים' && i.n !== 'חלב'); state.rcSug.asked = {};
    addItem('ביצים'); addItem('חלב'); await wait(600); const n3 = sugs();
    /* עריכת מוצר: 🔁 להוסיף אוטומטית → כל שבוע */
    addItem('לחם'); const it = curList().items.find((i) => i.n === 'לחם'); openItemEdit(it.id);
    const tg0 = document.querySelector('#rc25tg').textContent; document.querySelector('#rc25tg').click();
    const expanded = document.querySelector('#rc25tg').getAttribute('aria-expanded'); document.querySelector('[data-rc25ev="7"]').click();
    const bread = rc24Live().find((x) => x.n === 'לחם'); const tg1 = document.querySelector('#rc25tg').textContent; const stopBtn = !!document.querySelector('[data-rc25stop]');
    openItemEdit(it.id); const tg2 = document.querySelector('#rc25tg').textContent; closeSheet();
    /* הכפתור הקבוע של יאמי */
    renderBotChips(); const chip = [...document.querySelectorAll('#botChips button')].find((b) => b.textContent === '🔁 פריט קבוע');
    const chipReply = await ask('🔁 פריט קבוע'); const q = await ask('טונה'); const a = await ask('כל שבוע');
    return { nudge, sug, chips, chipBtns, n1, yes, every: rule && rule.every, n2, no, noted: !!state.rcSug.no['ביצים'], n3, tg0, expanded, bread: bread && bread.every + '/' + bread.q, tg1, stopBtn, tg2, chip: !!chip, chipReply, q, tuna: (rc24Live().find((x) => x.n === 'טונה') || {}).every };
  });
  assert(/שמתי לב שאת קונה חלב בערך כל 4 ימים/.test(r.nudge || ''), 'בועה: ' + r.nudge);
  assert(/^💡 שמתי לב שאת קונה חלב בערך כל 4 ימים\. רוצה שאוסיף אותו לבד\?$/.test(r.sug) && r.chips === '✅ כן, כל 4 ימים|לא תודה' && r.chipBtns === 2, 'הצעה: ' + r.sug + ' / ' + r.chips + ' / ' + r.chipBtns);
  assert(r.n1 === 1 && r.every === 4 && /אוסיף אוטומטית כל 4 ימים/.test(r.yes), 'אישור: ' + JSON.stringify(r));
  assert(r.n2 === 2 && /לא אציע שוב על ביצים/.test(r.no) && r.noted, 'סירוב: ' + JSON.stringify(r));
  assert(r.n3 === 2, 'הציעה שוב אחרי סירוב / על מוצר קבוע: ' + r.n3);
  assert(r.tg0 === '🔁 להוסיף אוטומטית' && r.expanded === 'true' && r.bread === '7/' && r.tg1 === '🔁 כל שבוע' && r.stopBtn && r.tg2 === '🔁 כל שבוע', 'עריכת מוצר: ' + JSON.stringify(r));
  assert(r.chip && /מה להוסיף ובאיזו תדירות/.test(r.chipReply) && /כל כמה זמן להוסיף טונה/.test(r.q) && r.tuna === 7, 'כפתור יאמי: ' + JSON.stringify(r));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('⌨️ הקלדה חכמה: אות אחת פותחת הצעות (מה שמתחיל בה קודם), בחירה מוסיפה לרשימה / ממלאת חיפוש, מקלדת עובדת', async () => {
  const { ctx, page, errors } = await newPage();
  await page.click('#inText'); await page.keyboard.type('ח');
  await page.waitForSelector('#smartAc:not([hidden]) li');
  const first = await page.$$eval('#smartAc li', (l) => l.map((x) => x.lastChild.textContent));
  assert(first.length > 1 && first.length <= 8, 'מספר הצעות: ' + first.length);
  assert(first.includes('חלב'), 'אין "חלב": ' + first.join(','));
  const starts = first.map((n) => n.startsWith('ח')); const firstNot = starts.indexOf(false);
  assert(firstNot === -1 || starts.slice(firstNot).every((x) => !x), 'מה שמתחיל ב-ח לא ראשון: ' + first.join(','));
  assert(await page.$eval('#inText', (e) => e.getAttribute('aria-expanded')) === 'true', 'aria-expanded');
  await page.keyboard.type('לב');
  const before = await page.evaluate(() => state.lists.find((l) => l.id === state.active).items.filter((i) => i.n === 'חלב סויה').length);
  await page.locator('#smartAc li', { hasText: 'חלב סויה' }).click();
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ n: state.lists.find((l) => l.id === state.active).items.filter((i) => i.n === 'חלב סויה').length, v: document.querySelector('#inText').value, open: !document.querySelector('#smartAc').hidden }));
  assert(r.n === before + 1, 'חלב סויה לא נוסף לרשימה');
  assert(r.v === '' && !r.open, 'השדה לא התנקה / ההצעות לא נסגרו');
  // חיפוש במאגר ➕ — חיצים ו-Enter בוחרים, והרשימה מסתננת
  await page.evaluate(() => document.querySelector('#btnPlus').click()); await page.click('#inCatSearch'); await page.keyboard.type('עגב'); // בעיצוב 2.0: "כל המוצרים לפי קטגוריות" נפתח מ"הבית שלי" ← קטגוריות
  await page.waitForSelector('#smartAc:not([hidden]) li');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  const c = await page.evaluate(() => ({ v: document.querySelector('#inCatSearch').value, list: document.querySelector('#catList').textContent }));
  assert(c.v.startsWith('עגבני'), 'נבחר: ' + c.v);
  assert(c.list.includes(c.v) && !c.list.includes('חלב סויה'), 'רשימת המוצרים לא הסתננה'); // "עגבניה" או "עגבניות" — שתיהן במאגר
  // אות באמצע מילה: "שרי" מוצא "עגבניות שרי" (מילה שנייה)
  await page.fill('#inCatSearch', ''); await page.keyboard.type('שרי');
  await page.waitForSelector('#smartAc:not([hidden]) li');
  assert((await page.$$eval('#smartAc li', (l) => l.map((x) => x.textContent))).some((x) => x.includes('עגבניות שרי')), 'אין "עגבניות שרי"');
  await page.keyboard.press('Escape');
  assert(await page.$eval('#smartAc', (e) => e.hidden), 'Esc לא סוגר');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🟢 מונה המחוברים: משתמש רגיל לא רואה כברירת מחדל, גם אם השרת מחזיר מספרים; מנהל רואה; "להציג למשתמשים" מציג', async () => {
  const { ctx, page, errors } = await newPage();
  const D = { 'rpc:site_stats': { users: 57, online: 4 } };
  const vis = () => page.evaluate(() => !document.querySelector('#stats16').hidden);
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; uiCfg = {}; }, D);
  await page.evaluate(() => statsRefresh()); await page.waitForTimeout(200);
  assert(!(await vis()), 'משתמש רגיל רואה את המונה');
  await page.evaluate(() => { uiCfg = { statsHidden: false }; applyUi(); }); await page.waitForTimeout(200);
  assert(!(await vis()), 'ההגדרה הישנה statsHidden:false חושפת את המונה');
  await page.evaluate(() => { uiCfg = { statsShown: true }; applyUi(); }); await page.waitForTimeout(200);
  assert(await vis(), 'המנהל בחר להציג — ועדיין מוסתר');
  await page.evaluate(() => { uiCfg = {}; authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; statsRefresh(); }); await page.waitForTimeout(200);
  assert(await vis(), 'המנהל לא רואה את המונה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('✍️ כתיב נכון במאגר: חרדל (לא חרדה), פירות יער, תפוצ׳יפס, סילקא לראש השנה; "חרדה" שנשמר מזוהה כחרדל', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(() => ({ keys: Object.keys(P), alias: NORMP[norm('חרדה')] || ALIAS['חרדה'], ready: READY165.map((x) => x.items).join('\n') }));
  for (const bad of ['חרדה', 'פיצוחי יער', 'חטיף תפוצי תירס']) assert(!r.keys.includes(bad), 'עדיין במאגר: ' + bad);
  for (const good of ['חרדל', 'פירות יער', 'תפוצ׳יפס', 'טחינה הר ברכה']) assert(r.keys.includes(good), 'חסר במאגר: ' + good);
  assert(r.alias === 'חרדל', '"חרדה" לא מזוהה כחרדל: ' + r.alias);
  const cats = await page.evaluate(() => ['מלפפונים', 'לימונים', 'חטיפים', 'תבלינים', 'תה', 'תה ויסוצקי'].map((n) => resolveCat(n)));
  assert(cats.join(',') === 'ירקות,פירות,מאפים וחטיפים,רטבים וממרחים,שתייה,שתייה', 'קטגוריות (אות סופית): ' + cats.join(','));
  assert(/^סילקא$/m.test(r.ready) && !/^(סילק|סלק)$/m.test(r.ready), 'בראש השנה צריך להיות סילקא');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧾 קבלה: חלון אחר שנפתח בזמן הקריאה לא מפיל את האתר (Cannot set properties of null)', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => {
    sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' };
    sb.functions.invoke = () => new Promise((res) => { window._rel = () => res({ data: { receipt: { store: 'רמי לוי', items: [{ name: 'חלב', qty: 1, price: 6 }] } }, error: null }); });
    openUpload('receipt'); upImgs.push('data:image/png;base64,iVBORw0KGgo='); document.querySelector('#upRead').click();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => { openSheet('אחר', '<p>חלון אחר</p>'); window._rel(); });
  await page.waitForTimeout(400);
  assert(!errors.length, errors.join(' | '));
  // ובלי החלפת חלון — הקבלה מוצגת לאישור כרגיל
  await page.evaluate(() => { openUpload('receipt'); upImgs.push('data:image/png;base64,iVBORw0KGgo='); document.querySelector('#upRead').click(); });
  await page.waitForTimeout(200); await page.evaluate(() => window._rel()); await page.waitForTimeout(400);
  assert(await page.evaluate(() => !!document.querySelector('#upOut #upConfirm')), 'הקבלה לא הוצגה לאישור');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🆕 v26: כמה חסכתי, הסל השבועי, התראת מחיר, מחשבון כמויות, רשימות לאירועים, מצב קנייה, מדווחי החודש, הזמנת חברים', async () => {
  const { ctx, page, errors } = await newPage();
  const now = new Date().toISOString();
  const P = (product, chain, price) => ({ product, product_key: product, chain, price, currency: 'ILS', status: 'approved', created_at: now, updated_at: now });
  const D = { prices: [P('חלב', 'רמי לוי', 6), P('חלב', 'שופרסל', 7.5), P('לחם', 'רמי לוי', 8), P('לחם', 'שופרסל', 9)],
    'rpc:reporters_month': [{ rank: 1, name: '', reports: 12, confirms: 3, is_me: false }, { rank: 2, name: 'בודק', reports: 5, confirms: 1, is_me: true }],
    'rpc:my_ref_code': 'abcd1234', 'rpc:my_referrals': 3 };
  await page.evaluate((D) => { window.P26 = (product, chain, price) => ({ product, product_key: product, chain, price, currency: 'ILS', status: 'approved', created_at: new Date().toISOString() }); sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; state.history = []; state.savings = []; state.basketSnaps = []; ['חלב', 'לחם'].forEach((n) => addItem(n, '')); render(); }, D);
  // 6. מצב קנייה — לפי מחלקות, סימון בלחיצה
  await page.click('[data-shop26]');
  assert(await page.evaluate(() => !document.querySelector('#shop26').hidden), 'מצב קנייה לא נפתח');
  const order = await page.$$eval('#shop26 h3', (h) => h.map((x) => x.textContent));
  // אותו סדר קטגוריות כמו בתצוגת הקטגוריות ברשימה (CATS) — מוצרי חלב לפני לחמים
  assert(await page.evaluate((o) => o.findIndex((x) => x.includes('מוצרי חלב')) < o.findIndex((x) => x.includes('לחמים')) && CATS.indexOf('מוצרי חלב') < CATS.indexOf('לחמים'), order), 'סדר המחלקות: ' + order.join('|'));
  await page.locator('#shop26 [data-s26]', { hasText: 'לחם' }).click();
  assert(await page.evaluate(() => curList().items.some((i) => i.done && i.n === 'לחם')), 'לחיצה לא סימנה');
  await page.click('[data-s26x]');
  // 1. כמה חסכתי — השוואה ואז סיום קנייה בחנות הזולה
  await page.evaluate(async () => { await basketCompare(); state.history.unshift({ ts: Date.now() + 1000, listName: 'סופר', store: 'רמי לוי', items: [{ n: 'חלב' }] }); openSavings26(); });
  const sv = await page.$eval('#v8SheetBody .v26big', (e) => e.textContent);
  assert(/1\.5/.test(sv), 'חיסכון: ' + sv); // לחם סומן במצב קנייה — נשאר חלב: 7.5 − 6
  // 2. הסל השבועי — הודעה בפעמון
  await page.evaluate(async () => { state.recurring = [{ n: 'חלב', every: 2 }, { n: 'לחם', every: 7 }]; state.weekBasket = null; await weeklyCheck26(true); });
  const wk = await page.evaluate(() => ({ wb: state.weekBasket, bell: inbox.some((x) => /^wk-/.test(x.id)) }));
  assert(wk.wb && wk.wb.chain === 'רמי לוי' && wk.wb.save === 2.5 && wk.bell, 'סל שבועי: ' + JSON.stringify(wk));
  // 3. התראת מחיר
  await page.evaluate(async (D) => { sb = __stub(Object.assign({}, D, { prices: [P26('טיטולים', 'רמי לוי', 39.9), P26('טיטולים', 'שופרסל', 49)] })); alertAdd26('טיטולים', 45); await alertsCheck26(true); }, D);
  assert(await page.evaluate(() => inbox.some((x) => /^pa-/.test(x.id) && x.title.includes('טיטולים'))), 'לא הגיעה התראת מחיר');
  await page.evaluate(() => openAlerts26());
  assert(await page.$eval('#v8SheetBody', (e) => e.textContent.includes('טיטולים')), 'ההתראה לא ברשימת ההתראות');
  // 4. מחשבון כמויות — 12 סועדים בליל שבת → 3 חלות
  await page.evaluate(() => openCalc26('fri', 12));
  const rows = await page.$$eval('#v8SheetBody tbody tr', (r) => r.map((x) => x.textContent));
  assert(rows.some((x) => x.includes('חלות') && x.includes('3')), 'חלות ל-12: ' + rows.join('|'));
  await page.click('#c26add');
  assert(await page.evaluate(() => curList().items.some((i) => i.n === 'חלות' && /^3/.test(i.q))), 'החלות לא נוספו לרשימה');
  // 5. רשימות מוכנות לאירועים
  assert(await page.evaluate(() => ['ברית', 'בר מצווה', 'שבע ברכות', 'קידוש בבית הכנסת'].every((n) => READY165.some((r) => r.n === n))), 'חסרות רשימות לאירועים');
  // 9. המדווחים של החודש
  await page.evaluate(() => openTop26()); await page.waitForTimeout(200);
  const top = await page.$eval('#v8SheetBody', (e) => e.textContent);
  assert(top.includes('מדווח/ת') && top.includes('בודק') && /במקום\s*2/.test(top), 'טבלת מדווחים: ' + top.slice(0, 200));
  // 10. הזמנת חברים
  await page.evaluate(() => openInvite26()); await page.waitForTimeout(200);
  const inv = await page.evaluate(() => ({ link: document.querySelector('#v8SheetBody input').value, txt: document.querySelector('#v8SheetBody').textContent }));
  assert(inv.link.endsWith('/?ref=abcd1234') && inv.txt.includes('שגריר'), 'הזמנה: ' + JSON.stringify(inv).slice(0, 200));
  // יאמי
  await page.evaluate(() => { closeSheet(); sendToBot('שבת עם 20 אורחים'); }); await page.waitForTimeout(600);
  assert(await page.evaluate(() => document.querySelector('#v8Sheet').classList.contains('open') && document.querySelector('#c26n').value === '20'), 'יאמי לא פתחה את המחשבון');
  for (const [msg, type] of [['שבע ברכות ל-40 אורחים', 'sheva'], ['ברית ל-60 מוזמנים', 'brit'], ['בר מצווה 120 איש', 'bar'], ['קידוש ל-80 אנשים', 'kiddush']]) {
    await page.evaluate((m) => { closeSheet(); sendToBot(m); }, msg); await page.waitForTimeout(500);
    const got = await page.evaluate(() => document.querySelector('#c26t') && document.querySelector('#c26t').value);
    assert(got === type, msg + ' → ' + got);
  }
  // 7. התפריט
  assert(await page.evaluate(() => ['miSave26', 'miWeek26', 'miAlert26', 'miShop26', 'miCalc26', 'miTop26', 'miInv26'].every((id) => document.getElementById(id))), 'חסרים כפתורים בתפריט');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👀 ניסיון בלי הרשמה + 📲 קיצור דרך למצב קנייה + 💌 קישור הזמנה נשמר', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  await ctx.route(/supabase\.(co|js)|fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await ctx.addInitScript(() => { localStorage.setItem('yam_tour165', '1'); window.__fakeSb = true; });
  await ctx.addInitScript(STUB);
  // בלי חיבור לענן האתר נכנס למצב "בלי חשבון" — כאן מדמים שיש שרת, כדי לראות את מסך הכניסה עם "לנסות בלי הרשמה"
  await ctx.addInitScript(() => { Object.defineProperty(window, 'supabase', { configurable: true, get() { return { createClient: () => window.__stub({}) }; } }); });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '?ref=abcd1234&a=shop'); await page.waitForTimeout(1500);
  assert(await page.evaluate(() => localStorage.getItem('yam_ref') === 'abcd1234' && !location.search.includes('ref=')), 'קוד ההזמנה לא נשמר');
  assert(await page.isVisible('#btnGuest'), 'אין כפתור "לנסות בלי הרשמה"');
  await page.click('#btnGuest'); await page.waitForTimeout(900);
  const g = await page.evaluate(() => ({ login: document.querySelector('#login').classList.contains('open'), bar: !!document.querySelector('#guest26'), guest: !!(state.user && state.user.guest), shop: !!document.querySelector('#shop26') && !document.querySelector('#shop26').hidden }));
  assert(!g.login && g.bar && g.guest, 'מצב ניסיון: ' + JSON.stringify(g));
  assert(g.shop, 'קיצור הדרך ?a=shop לא פתח את מצב הקנייה');
  await page.click('[data-s26x]'); await page.click('#guest26 button');
  assert(await page.evaluate(() => document.querySelector('#login').classList.contains('open')), '"הרשמה חינם" לא פותח את הכניסה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👤 אזור אישי: כרטיס פרופיל, רשימה מקופלת, תמונת פרופיל (העלאה, הסרה, נשמרת בחשבון), טלפון', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { window.__upd = []; const st = __stub({ 'profiles:one': { avatar: null } }); const f = st.from; st.from = (n) => { const c = f(n); if (n !== 'profiles') return c; return new Proxy(c, { get(t, p) { if (p === 'update') return (v) => { window.__upd.push(v); return c; }; return t[p]; } }); }; sb = st; authUser = { id: 'me', email: 'x@y.z' }; openMe('info'); });
  await page.waitForTimeout(300);
  const L = await page.evaluate(() => { const b = document.querySelector('#meBody'); return { first: b.children[0].className, second: b.children[1].className, secs: [...b.querySelectorAll('.mesec')].map((d) => d.dataset.k), open: [...b.querySelectorAll('.mesec')].some((d) => d.open), me28: !!b.querySelector('.mehero #me28') }; });
  assert(L.first.includes('mehero') && L.second === 'metiles' && L.me28, 'סדר: ' + JSON.stringify(L));
  assert(['me7info', 'me7addr', 'me27alg', 'me26inv', 'me9acct'].every((k) => L.secs.includes(k)) && L.secs[L.secs.length - 1] === 'me9acct' && !L.open, 'רשימה מקופלת: ' + JSON.stringify(L));
  // טלפון: בלי שורת לשוניות כפולה; דף שאין לו קיצור דרך — שורה ברשימה, ובתוכו חץ חזרה
  const NV = await page.evaluate(() => ({ seg: getComputedStyle(document.querySelector('#meSeg')).display, links: [...document.querySelectorAll('#meBody [data-golink]')].map((x) => x.dataset.golink) }));
  assert(NV.seg === 'none' && ['products', 'stores', 'orders', 'habits'].every((k) => NV.links.includes(k)) && !NV.links.includes('budget'), 'ניווט: ' + JSON.stringify(NV));
  await page.click('[data-golink="stores"]'); await page.waitForTimeout(150);
  assert(await page.evaluate(() => meTab === 'stores' && !document.querySelector('#me104back').hidden), 'לא עבר לדף החנויות / אין חץ חזרה');
  await page.click('#me104back'); await page.waitForTimeout(150);
  assert(await page.evaluate(() => meTab === 'info' && document.querySelector('#me104back').hidden), 'החץ לא חזר לאזור האישי');
  // נפתח — ונשאר פתוח אחרי שמירה (המסך נבנה מחדש)
  await page.click('.mesec[data-k="me7addr"]>summary'); await page.fill('#maStreet', 'הרצל 1'); await page.click('#meSaveAddr'); await page.waitForTimeout(200);
  await page.evaluate(() => renderMe());
  assert(await page.evaluate(() => document.querySelector('.mesec[data-k="me7addr"]').open && document.querySelector('.mesec[data-k="me7addr"] .mess').textContent.includes('הרצל 1')), 'הכתובת לא נשמרה או הקטע נסגר');
  // תמונה: לחיצה על העיגול פותחת בחירת קובץ, התמונה מוקטנת ונשלחת לחשבון
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#me104av')]);
  await fc.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(500);
  const P = await page.evaluate(() => ({ img: !!document.querySelector('#me104av img.av104'), sent: window.__upd.some((v) => /^data:image\/jpeg;base64,/.test(v.avatar || '')), len: JSON.parse(localStorage.getItem('yam_pic104')).p.length }));
  assert(P.img && P.sent && P.len < 40000, 'תמונה: ' + JSON.stringify(P));
  await page.click('#me104av'); await page.click('[data-p104="del"]'); await page.waitForTimeout(200);
  const D = await page.evaluate(() => ({ img: !!document.querySelector('#me104av img'), txt: document.querySelector('#me104av').textContent, sent: window.__upd.slice(-1)[0] }));
  assert(!D.img && D.txt === 'ב' && D.sent && D.sent.avatar === null, 'הסרה: ' + JSON.stringify(D));
  // טלפון (רשות): מספר לא תקין לא נשמר; תקין נשמר בחשבון בצורה אחידה 972...
  await page.click('.mesec[data-k="me104tel"]>summary'); await page.fill('#meTel', '12345'); await page.click('#meTelSave'); await page.waitForTimeout(200);
  assert(await page.evaluate(() => !window.__upd.some((v) => 'phone' in v)), 'מספר לא תקין נשמר');
  await page.fill('#meTel', '050-123 4567'); await page.click('#meTelSave'); await page.waitForTimeout(300);
  const TL = await page.evaluate(() => ({ sent: window.__upd.filter((v) => 'phone' in v).map((v) => v.phone), sum: document.querySelector('.mesec[data-k="me104tel"] .mess').textContent }));
  assert(TL.sent.join() === '972501234567' && TL.sum === '050-1234567', 'טלפון: ' + JSON.stringify(TL));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💌 הזמנות: המנהל רואה בבק אופיס מי נרשם ודרך מי; המשתמש רואה באזור האישי כמה נרשמו דרכו', async () => {
  const { ctx, page, errors } = await newPage();
  const D = { 'rpc:my_referrals': 4, 'rpc:my_badges': [{ e: '🎖️', l: 'שגריר' }], 'rpc:my_share_people': [{ name: 'יעקב', at: '2026-10-14T09:00:00Z', new: true, channel: 'wa', place: 'group: משפחה' }, { name: 'שרה', at: '2026-10-13T09:00:00Z', new: false, channel: '', place: '' }], 'rpc:admin_referrals': [
    { created_at: '2026-10-14T09:00:00Z', referred_name: 'יעקב', referred_email: 'y@x.com', referrer_id: 'u1', referrer_name: 'משה', referrer_email: 'm@x.com' },
    { created_at: '2026-10-13T09:00:00Z', referred_name: 'שרה', referred_email: 's@x.com', referrer_id: 'u1', referrer_name: 'משה', referrer_email: 'm@x.com' },
    { created_at: '2026-10-12T09:00:00Z', referred_name: 'דוד', referred_email: 'd@x.com', referrer_id: 'u2', referrer_name: 'רחל', referrer_email: 'r@x.com' }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; openMe('info'); }, D);
  await page.waitForTimeout(300);
  const me = await page.evaluate(() => ({ n: document.querySelector('#me26n') && document.querySelector('#me26n').textContent, badge: document.querySelector('#me26b').textContent }));
  assert(me.n === '4' && me.badge.includes('שגריר'), 'אזור אישי: ' + JSON.stringify(me));
  // האימוג'י 🆕 מוצג כאייקון (svg data-n="badge-plus")
  const ppl = await page.evaluate(() => { const e = document.querySelector('#me44ppl'); return e ? e.textContent + (e.querySelector('svg[data-n="badge-plus"]') ? '🆕' : '') : ''; });
  assert(ppl.includes('יעקב') && ppl.includes('שרה') && ppl.includes('🆕') && ppl.includes('וואטסאפ · קבוצה') && !ppl.includes('@'), 'אזור אישי: לא רואים מי הצטרף דרכי: ' + ppl);
  await page.evaluate((D) => { document.querySelector('#meOverlay').classList.remove('open'); sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('referrals'); }, D);
  await page.waitForTimeout(400);
  const bo = await page.$eval('#boMain', (e) => e.textContent);
  assert(bo.includes('יעקב') && bo.includes('משה') && bo.includes('דוד') && bo.includes('רחל') && /3\s*נרשמו דרך הזמנה/.test(bo), 'בק אופיס: ' + bo.slice(0, 300));
  assert(await page.evaluate(() => { const b = document.querySelector('#boNav [data-s="referrals"]'); return !!b && !b.hidden; }), 'אין כפתור בבק אופיס');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📷 בק אופיס ← משתמשים: מי העלה תמונת פרופיל, התמונה בגדול, סינון והסרה', async () => {
  const { ctx, page, errors } = await newPage();
  const n = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d'); x.fillStyle = '#4a8'; x.fillRect(0, 0, 8, 8); const pic = c.toDataURL('image/jpeg', .8);
    window.__upd = []; sb = __stub({ 'rpc:admin_user_list': [{ id: 'u1', name: 'משה', email: 'm@x.com', created_at: '2026-12-01T09:00:00Z', last_seen: '2026-12-12T09:00:00Z', confirmed: true, role: '' }, { id: 'u2', name: 'דוד', email: 'd@x.com', created_at: '2026-12-02T09:00:00Z', last_seen: '2026-12-12T09:00:00Z', confirmed: true, role: '' }, { id: 'u3', name: 'יעקב', email: 'y@x.com', created_at: '2026-12-03T09:00:00Z', last_seen: '2026-12-12T09:00:00Z', confirmed: true, role: '' }],
      profiles: [{ id: 'u1', avatar: pic }, { id: 'u3', avatar: 'data:text/html,<b>x</b>' }] });
    const f = sb.from; sb.from = (t) => { const q = f(t); if (t !== 'profiles') return q; return new Proxy(q, { get(tg, p) { if (p === 'update') return (v) => { window.__upd.push(v); return q; }; return tg[p]; } }); };
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; state.user = { id: 'me', name: 'מנהל', email: 'owner@x.com' }; openBO('users'); return 1; });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => ({ btn: [...document.querySelectorAll('#utb [data-pic]')].map((b) => b.dataset.pic), img: [...document.querySelectorAll('#utb [data-pic] img')].map((i) => i.closest('[data-pic]').dataset.pic), lbl: document.querySelector('#upic').parentNode.textContent }));
  assert(r.btn.join() === 'u1,u3' && r.img.join() === 'u1' && r.lbl.includes('(2)'), 'תמונות בטבלה (תמונה לא תקינה לא מוצגת): ' + JSON.stringify(r));
  await page.click('#upic');
  assert(await page.evaluate(() => document.querySelectorAll('#utb tr').length) === 2, 'הסינון "רק עם תמונה" לא עובד');
  await page.click('#utb [data-pic="u1"]');
  const d = await page.evaluate(() => { const v = document.querySelector('.upv16'); return v ? { img: !!v.querySelector('img[src^="data:image/jpeg"]'), name: v.textContent.includes('משה') } : null; });
  assert(d && d.img && d.name, 'התמונה בגדול לא נפתחה: ' + JSON.stringify(d));
  await page.evaluate(() => { window.uiConfirm = () => Promise.resolve(true); });
  await page.click('.upv16 [data-pdel]'); await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ upd: window.__upd, open: !!document.querySelector('.upv16'), rows: document.querySelectorAll('#utb tr').length }));
  assert(after.upd.length === 1 && after.upd[0].avatar === null && !after.open && after.rows === 1, 'הסרת התמונה: ' + JSON.stringify(after));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👀 אורח: בלי יאמי, נספר אנונימית, ובבק אופיס רואים כמה ניסו ומי נרשם; ⚠️ אלרגיות; 📖 ספריא בבק אופיס', async () => {
  const { ctx, page, errors } = await newPage();
  const calls = await page.evaluate(() => { window.__rpc = []; sb = __stub({ 'rpc:admin_guest_stats': { total: 40, d7: 12, d30: 30, returned: 9, converted: 8, list: [{ first_at: '2026-10-10T08:00:00Z', converted_at: '2026-10-12T09:00:00Z', visits: 3, name: 'חיים', email: 'c@x.com' }] } });
    const r = sb.rpc; sb.rpc = (n, a) => { window.__rpc.push(n); return r(n, a); }; authUser = null; state.user = { name: 'אורח', email: '', offline: true, guest: true };
    localStorage.removeItem('yam_guest_ping'); afterEnter(); openBot(); return 1; });
  await page.waitForTimeout(300);
  const g = await page.evaluate(() => ({ yami: document.querySelector('#botSheet').classList.contains('open'), msg: document.querySelector('#v8SheetBody').textContent, rpc: window.__rpc.slice() }));
  assert(!g.yami && g.msg.includes('לרשומים בלבד'), 'אורח פתח את יאמי: ' + JSON.stringify(g).slice(0, 200));
  assert(g.rpc.includes('guest_ping'), 'האורח לא נספר: ' + g.rpc);
  await page.evaluate(() => { closeSheet(); document.querySelector('#botFab').click(); });
  assert(await page.evaluate(() => !document.querySelector('#botSheet').classList.contains('open')), 'כפתור יאמי נפתח לאורח');
  // נרשם → מסמנים המרה
  await page.evaluate(() => { closeSheet(); state.user.guest = true; authUser = { id: 'u9', email: 'new@x.com' }; localStorage.removeItem('yam_guest_conv'); guestConvert27(); });
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => window.__rpc.includes('guest_converted')), 'ההרשמה לא קושרה לניסיון');
  // אלרגיות: אזהרה בכרטיס של מוצר
  await page.evaluate(() => { meData().allergies = ['בוטנים']; });
  const card = await page.evaluate(() => offCard({ name: 'במבה', brand: 'אסם', qty: '', img: '', allergens: ['בוטנים'], code: '7290000066318' }));
  assert(card.includes('⛔') && card.includes('בוטנים'), 'אין אזהרת אלרגיה');
  await page.evaluate(() => openAllergies27());
  assert(await page.evaluate(() => document.querySelector('[data-a27="בוטנים"]').checked), 'האלרגיה לא נשמרה');
  // בבק אופיס
  await page.evaluate(() => { closeSheet(); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; state.user = { id: 'me', name: 'מנהל', email: 'owner@x.com' }; openBO('guests'); });
  await page.waitForTimeout(400);
  const bo = await page.$eval('#boMain', (e) => e.textContent);
  assert(bo.includes('40') && bo.includes('חיים') && bo.includes('20%'), 'בק אופיס אורחים: ' + bo.slice(0, 200));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👋 היכרות חובה: נפשות+עיר חובה, חנויות וקצב עם "אחר כך"; אחוז מילוי; כמויות לבד; לפי חנות; יום לפני הקנייה', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; state.me = {}; state.history = []; state.recurring = []; curList().items = []; render(); askCity(); });
  await page.waitForTimeout(200);
  assert(await page.isVisible('#onb28'), 'ההיכרות לא נפתחה');
  await page.click('#onb28next');
  assert(await page.isVisible('#onb28err'), 'אפשר היה לדלג על שלב החובה');
  await page.keyboard.press('Escape');
  assert(await page.isVisible('#onb28'), 'Esc סגר את שלב החובה');
  for (let i = 0; i < 2; i++) await page.click('[data-inc="adults"]');
  for (let i = 0; i < 3; i++) await page.click('[data-inc="kids"]');
  // יותר מ-60 רשתות: אף אחת לא נחתכת (שוק העיר ושערי רווחה היו בסוף הרשימה ונעלמו), והסופרים בקבוצה "מתאים לכאן"
  await page.evaluate(() => { chainsCache = Array.from({ length: 70 }, (_, i) => ({ name: 'חנות ' + i, kind: 'store', category: 'other' })).concat([{ name: 'שוק העיר', kind: 'store', category: 'supermarket' }, { name: 'שערי רווחה', kind: 'store', category: 'supermarket' }]); });
  await page.fill('#onb28city', 'בני ברק'); await page.click('#onb28next');
  const fits = await page.$$eval('#onb28w_super optgroup:nth-of-type(1) option', (o) => o.map((x) => x.value));
  assert(fits.includes('שוק העיר') && fits.includes('שערי רווחה') && fits.includes('רמי לוי'), 'חסרות רשתות באשף: ' + fits.join(','));
  assert(await page.$$eval('#onb28w_super option', (o) => o.length) > 70, 'רשימת החנויות באשף נחתכה');
  await page.selectOption('#onb28w_super', 'מכולת שכונתית'); await page.selectOption('#onb28w_veg', 'ירקן שכונתי');
  await page.selectOption('#onb28w_meat', 'אטליז שכונתי'); await page.selectOption('#onb28w_bread', 'מאפייה שכונתית');
  await page.click('#onb28next');
  const tomorrow = await page.evaluate(() => (new Date().getDay() + 1) % 7);
  await page.click('[data-day="' + tomorrow + '"]'); await page.click('[data-every="week"]'); await page.click('[data-mode="store"]'); await page.click('#onb28 [data-alg=""]');
  await page.click('#onb28next');
  const r = await page.evaluate(() => ({ open: !!document.querySelector('#onb28'), pct: profilePct28(), ppl: people28(prof28()), city: meData().city }));
  assert(!r.open && r.pct === 100 && r.ppl === 5 && r.city === 'בני ברק', 'סיום: ' + JSON.stringify(r) + JSON.stringify(await page.evaluate(() => profileChecks28().filter((x) => !x[1]).map((x) => x[0]))) + JSON.stringify(await page.evaluate(() => [prof28(), meData().allergies])));
  // כמויות לבד: 5 נפשות → חלב 4
  await page.evaluate(() => addItem('חלב', ''));
  assert(await page.evaluate(() => curList().items.find((i) => i.n === 'חלב').q === '4'), 'כמות החלב לא לפי הבית');
  // לפי חנות
  await page.evaluate(() => { addItem('עגבניות', ''); render(); }); await page.click('[data-bystore28]');
  const groups = await page.$$eval('#paneList .grp h3', (h) => h.map((x) => x.textContent));
  assert(groups.some((g) => g.includes('ירקן שכונתי')) && groups.some((g) => g.includes('מכולת שכונתית')), 'לפי חנות: ' + groups.join('|'));
  // יום לפני הקנייה
  await page.evaluate(() => { prof28().staples = ['לחם', 'ביצים']; dayBefore28(); openBot(); }); await page.waitForTimeout(600);
  const db = await page.evaluate(() => ({ bell: inbox.some((x) => /^db-/.test(x.id)), bot: state.bot.slice(-1)[0].txt }));
  assert(db.bell && db.bot.includes('מחר יום הקנייה') && db.bot.includes('לחם'), 'יום לפני: ' + JSON.stringify(db).slice(0, 200));
  await page.evaluate(() => sendToBot('להוסיף הכל')); await page.waitForTimeout(500);
  assert(await page.evaluate(() => curList().items.some((i) => i.n === 'לחם' && /^\d/.test(i.q))), '"להוסיף הכל" לא הוסיף עם כמות');
  // אזור אישי + מחשבון
  await page.evaluate(() => openMe('info')); await page.waitForTimeout(200);
  assert(await page.$eval('#me28', (e) => e.textContent.includes('100%')), 'אין אחוז מילוי באזור האישי');
  await page.evaluate(() => { document.querySelector('#meOverlay').classList.remove('open'); openCalc26('fri'); });
  assert(await page.$eval('#c26n', (e) => e.value) === '5', 'המחשבון לא התחיל ממספר הנפשות');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});
await test('🏪 אשף "איפה קונים": כשהרשתות עוד לא נטענו — טוען אותן ומציג את כולן (לא רק 5 ברירת המחדל); בטלפון החלון לא חתוך', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 360, height: 740 } });
  await page.evaluate(() => { chainsCache = []; sb = __stub({ chains: [{ name: 'שופרסל', kind: 'store', status: 'approved', category: 'supermarket' }, { name: 'ויקטורי', kind: 'store', status: 'approved', category: 'supermarket' }, { name: 'יוחננוף', kind: 'store', status: 'approved', category: 'supermarket' }] });
    authUser = { id: 'me2', email: 'x@y.z' }; state.me = { city: 'בני ברק', profile: { adults: 2 } }; openOnboarding28(2); });
  await page.waitForTimeout(300);
  const sup = await page.$$eval('#onb28w_super option', (o) => o.map((x) => x.value));
  assert(['שופרסל', 'ויקטורי', 'יוחננוף', 'רמי לוי'].every((n) => sup.includes(n)), 'חסרות רשתות: ' + sup.join(','));
  const w = await page.$eval('#onb28w_super', (s) => [s.getBoundingClientRect().width, s.closest('.qpcard').clientWidth]);
  assert(w[0] > w[1] * 0.8, 'הרשימה צרה מדי בטלפון: ' + w.join('/'));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📢 פרסום עדכון: הודעה קצרה / מה חדש מהבק אופיס; "מה חדש" בלי חובת גלילה; "שתפו אותי" עם הקישור האישי', async () => {
  const { ctx, page, errors } = await newPage();
  // שתפו אותי → קישור אישי לכל שיתוף: וואטסאפ שואל לאן (קבוצה / סטטוס / אדם אחד) ונרשם בשרת
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; window.__rpc = []; const r = sb.rpc; sb.rpc = (n, a) => { window.__rpc.push([n, a]); return r(n, a); }; });
  await page.click('#btnShareSite'); await page.waitForTimeout(300);
  await page.click('#shpop18 [data-net="wa"]');
  const places = await page.evaluate(() => [...document.querySelectorAll('#shpop18 [data-place]')].map((b) => b.dataset.place));
  assert(['group', 'status', 'private'].every((p) => places.includes(p)), 'וואטסאפ לא שואל לאן: ' + places);
  await page.fill('#shPlace44', 'משפחה');
  const sh = await page.evaluate(() => { let href = ''; const op = window.open; window.open = (u) => { href = u; return {}; };
    document.querySelector('#shpop18 [data-place="group"]').click(); window.open = op; return { href: decodeURIComponent(href), rpc: window.__rpc.find((x) => x[0] === 'share_link_create') }; });
  const tok = (sh.href.match(/\?s=([0-9a-z]{10})/) || [])[1];
  assert(tok && sh.rpc && sh.rpc[1].p_token === tok && sh.rpc[1].p_channel === 'wa' && sh.rpc[1].p_place === 'group: משפחה', '"שתפו אותי" לא יוצר קישור אישי: ' + JSON.stringify(sh));
  // קישור אחר בכל שיתוף, והעתקה שואלת איפה מדביקים
  await page.click('#btnShareSite'); await page.waitForTimeout(300); await page.click('#shpop18 [data-net="copy"]');
  assert(await page.evaluate(() => !!document.querySelector('#shpop18 [data-place="other"]')), 'העתקה לא שואלת איפה');
  // ✏️ "אחר": לא משתפים עד שכותבים לאן; ובכל דרך שיתוף (גם Gmail) שואלים לאן
  await page.click('#btnShareSite'); await page.waitForTimeout(300); await page.click('#shpop18 [data-net="gm"]');
  const ot = await page.evaluate(() => { window.__rpc = []; let opened = 0; const op = window.open; window.open = () => { opened++; return {}; };
    document.querySelector('#shpop18 [data-place="other"]').click(); const blocked = { opened, rpc: window.__rpc.length, need: document.querySelector('#shPlace44').classList.contains('need44') };
    document.querySelector('#shPlace44').value = 'פורום הורים'; document.querySelector('#shpop18 [data-place="other"]').click(); window.open = op;
    return { blocked, opened, rpc: (window.__rpc.find((x) => x[0] === 'share_link_create') || [])[1] }; });
  assert(ot.blocked.opened === 0 && ot.blocked.rpc === 0 && ot.blocked.need && ot.opened === 1 && ot.rpc && ot.rpc.p_channel === 'gm' && ot.rpc.p_place === 'other: פורום הורים', '"אחר" בשיתוף: ' + JSON.stringify(ot));
  await page.evaluate(() => { if (typeof closeShare18 === 'function') closeShare18(); });
  // בבק אופיס: מי שיתף, איפה, כמה נכנסו ומי הצטרף
  await page.evaluate(() => { sb = __stub({ 'rpc:admin_share_links': [{ token: 'abcdefghij', at: new Date().toISOString(), channel: 'wa', place: 'status', sharer: 'u1', name: 'משה', email: 'm@x.com', visits: 7, joins: [{ name: 'דוד', email: 'd@x.com', new: true, at: new Date().toISOString() }] },
    { token: 'abcdefghik', at: new Date().toISOString(), channel: 'copy', place: 'group: <b>x</b>', sharer: null, device: '1234', visits: 0, joins: [] }] }); });
  await page.evaluate(() => { authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('shares'); });
  await page.waitForTimeout(500);
  const bo = await page.evaluate(() => document.querySelector('#boMain').innerHTML);
  assert(bo.includes('וואטסאפ · סטטוס') && bo.includes('משה') && bo.includes('דוד') && bo.includes('🆕') && !bo.includes('<b>x</b>'), 'הבק אופיס לא מציג את קישורי השיתוף: ' + bo.slice(0, 300));
  // מה חדש: כפתור "הבנתי" פעיל מיד, ונקודות
  await page.evaluate(() => showUpdates([{ id: 'u1', title: 'מה חדש 🎉', body: 'שורה א\nשורה ב', created_at: new Date().toISOString() }]));
  const u = await page.evaluate(() => ({ dis: document.querySelector('#updOk').disabled, li: document.querySelectorAll('#updBody li').length, hint: document.querySelector('#updHint').hidden }));
  assert(!u.dis && u.li === 2 && u.hint, '"מה חדש" עדיין חופר: ' + JSON.stringify(u));
  await page.click('#updOk');
  // בבק אופיס
  await page.evaluate(() => { authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; window.uiConfirm = async () => true; window.__ins = []; const f = sb.from; sb.from = (n) => { const q = f(n); const ins = q.insert; return new Proxy(q, { get(t, p) { if (p === 'insert') return (row) => { window.__ins.push([n, row]); return f(n); }; return t[p]; } }); }; window.confirm = () => true; openBO('announce'); });
  await page.waitForTimeout(300);
  await page.click('#n29draft'); await page.click('#n29go'); await page.waitForTimeout(300);
  let ins = await page.evaluate(() => window.__ins);
  assert(ins.some(([n, r]) => n === 'site_updates' && r.title === 'חדש באתר רשימת קניות' && r.body.split('\n').length === 13 && r.body.includes('תג שגריר')) && ins.some(([n]) => n === 'yami_notes'), 'מה חדש לא פורסם: ' + JSON.stringify(ins).slice(0, 200));
  await page.evaluate(() => { window.__ins = []; openBO('announce'); }); await page.waitForTimeout(300);
  await page.click('[data-m29="short"]'); await page.fill('#s29', '🎉 חדש: מצב קנייה'); await page.click('#s29go'); await page.waitForTimeout(300);
  ins = await page.evaluate(() => window.__ins);
  assert(ins.length === 1 && ins[0][0] === 'yami_notes' && ins[0][1].body === '🎉 חדש: מצב קנייה', 'הודעה קצרה: ' + JSON.stringify(ins));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🐞 אחרי יציאה / משתמש אחר במכשיר: התראות מחיר, חיסכון וסל שבועי לא קורסים (reading length)', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(async () => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; state = defState(); state.active = state.lists[0].id;
    delete state.priceAlerts; delete state.savings; delete state.basketSnaps;
    await alertsCheck26(true); savMonths26(); await basketCompare([{ n: 'חלב', q: '' }]); openSavings26(); openAlerts26(); });
  const d = await page.evaluate(() => ({ pa: Array.isArray(defState().priceAlerts), sv: Array.isArray(defState().savings) }));
  assert(d.pa && d.sv, 'defState בלי הרשימות החדשות');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🐞 בק אופיס: מעבר ללשונית אחרת בזמן שהיסטוריית השינויים נטענת לא מפיל (loadAudit · setting innerHTML)', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  await page.evaluate(async () => {
    sb = __stub({}); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } };
    const from = sb.from; sb.from = (n) => n === 'audit_log' ? { select: () => ({ order: () => ({ limit: () => ({ eq() { return this; }, then: (r) => new Promise((ok) => setTimeout(() => ok({ data: [], error: null }), 600)).then(r) }) }) }) } : from(n);
    openBO('backup'); await new Promise((r) => setTimeout(r, 100)); document.querySelector('#boNav button[data-s="errors"]').click(); });
  await page.waitForTimeout(1200);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🐞 יומן תקלות: כל תקלה מוסברת בעברית — מה קרה, איפה ובאיזה מכשיר; שם הפונקציה נרשם', async () => {
  // דפדפן רגיל — "HeadlessChrome" של הבדיקות מסונן כבוט ולא נרשם ביומן
  const { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' });
  const IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const D = { client_errors: [
    { id: 1, msg: "Cannot read properties of undefined (reading 'length')", src: 'alertsCheck26 · /:9000:12', ua: IPH, ver: '18', created_at: new Date().toISOString(), user_id: 'u1' },
    { id: 2, msg: 'ZXing is not defined', src: 'startScan · /:5000:3', ua: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36', ver: '18', created_at: new Date().toISOString(), user_id: 'u2' }] };
  const x = await page.evaluate((D) => { const a = errExplain(D.client_errors[0]), b = errExplain(D.client_errors[1]);
    sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('errors'); return { a, b }; }, D);
  assert(/נתון שלא היה קיים/.test(x.a.what) && /התראות מחיר/.test(x.a.where) && x.a.who === 'אייפון · ספארי', 'הסבר: ' + JSON.stringify(x.a));
  assert(/חסר רכיב/.test(x.b.what) && /סריקת ברקוד/.test(x.b.where) && x.b.who === 'אנדרואיד · כרום', 'הסבר 2: ' + JSON.stringify(x.b));
  await page.waitForTimeout(300);
  const bo = await page.evaluate(() => ({ n: document.querySelectorAll('#boMain .errx').length, t: document.querySelector('#boMain').innerText }));
  assert(bo.n === 2 && /איפה:/.test(bo.t) && /אצל:/.test(bo.t) && /מה לעשות:/.test(bo.t), 'יומן בבק אופיס: ' + JSON.stringify(bo).slice(0, 300));
  // שגיאה אמיתית נרשמת עם שם הפונקציה
  const src = await page.evaluate(async () => { const calls = []; sb = { rpc: (n, a) => { calls.push(a); return Promise.resolve({}); } };
    setTimeout(function brokenThing39() { null.x; }, 0); await new Promise((r) => setTimeout(r, 200)); return calls.map((c) => c.p_src).join('|'); });
  assert(/brokenThing39 · /.test(src), 'שם הפונקציה לא נרשם: ' + src);
  await ctx.close();
});

await test('🐞 יומן תקלות לפי גרסה ודגם: האפליקציה שולחת גרסה ודגם, הבק אופיס מקבץ ומתריע בלוח הראשי', async () => {
  const APP = 'Mozilla/5.0 (Linux; Android 14; SM-S901B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.1';
  const { ctx, page, errors } = await newPage({ userAgent: APP, viewport: { width: 1366, height: 900 } });
  const sent = await page.evaluate(async () => { const calls = []; sb = { rpc: (n, a) => { calls.push(a); return Promise.resolve({}); } };
    setTimeout(function appThing61() { null.y; }, 0); await new Promise((r) => setTimeout(r, 200)); return calls[0] || {}; });
  assert(sent.p_app === '2.1' && sent.p_device === 'SM-S901B · Android 14' && /^[0-9a-f-]{36}$/.test(sent.p_dev || ''), 'לא נשלחו גרסה ודגם: ' + JSON.stringify(sent));
  errors.length = 0; // התקלה שגרמנו בכוונה
  const now = Date.now(), iso = (h) => new Date(now - h * 36e5).toISOString();
  const D = { client_errors: [
    { id: 1, msg: "Cannot read properties of null (reading 'qty')", src: 'renderList · /js/006.js:10:2', ua: APP, ver: '18', app_ver: '2.1', device: 'SM-S901B · Android 14', dev: 'd1', created_at: iso(1) },
    { id: 2, msg: "Cannot read properties of null (reading 'qty')", src: 'renderList · /js/006.js:10:2', ua: APP, ver: '18', app_ver: '2.1', device: 'SM-A525F · Android 13', dev: 'd2', created_at: iso(2) },
    { id: 3, msg: "Cannot read properties of null (reading 'qty')", src: 'renderList · /js/006.js:10:2', ua: APP, ver: '18', app_ver: '2.1', device: 'SM-S901B · Android 14', user_id: 'u3', created_at: iso(3) },
    { id: 4, msg: '💥 האפליקציה נסגרה בגלל תקלה: NullPointerException', src: 'native · Updater.openInstaller:120 · thread main', ua: APP, ver: '18', app_ver: '2.0', device: 'SM-A525F · Android 13', dev: 'd2', created_at: iso(5) },
    { id: 5, msg: 'ZXing is not defined', src: 'startScan · /:5000:3', ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36', ver: '18', app_ver: '', device: 'Android 10', dev: 'd9', created_at: iso(6) }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('errors'); }, D);
  await page.waitForTimeout(400);
  const bo = await page.evaluate(() => ({ n: document.querySelectorAll('#boMain .errx').length, t: document.querySelector('#boMain').innerText }));
  assert(bo.n === 3 && /אפליקציה 2\.1/.test(bo.t) && /אתר \(דפדפן\)/.test(bo.t) && /Samsung Galaxy S22 \(SM-S901B\)/.test(bo.t) && /3 מכשירים/.test(bo.t), 'סיכום לפי גרסה ודגם: ' + bo.t.slice(0, 600));
  assert(/הקוד של האפליקציה לאנדרואיד/.test(bo.t) && /NullPointerException/.test(bo.t), 'קריסה של האפליקציה לא מוסברת: ' + bo.t.slice(0, 900));
  await page.click('#boMain [data-ef="site"]'); await page.waitForTimeout(300);
  const site = await page.evaluate(() => document.querySelectorAll('#boMain .errx').length);
  assert(site === 1, 'סינון "רק אתר": ' + site);
  // בלוח הראשי: אותה תקלה ב-3 מכשירים השבוע — שורה בולטת
  await page.evaluate(() => openBO('dash')); await page.waitForTimeout(600);
  const dash = await page.evaluate(() => { const c = document.querySelector('#err61d0'); return c ? c.innerText : ''; });
  assert(/3 מכשירים/.test(dash) && /2\.1/.test(dash) && /Galaxy S22/.test(dash), 'אין שורה בלוח הראשי: ' + dash);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧭 עדכון שנכשל: כפתור הורדה בדפדפן (גם לגרסאות 2.0/2.1), העתקת קישור לסינון, ושורות כפולות מאוחדות בבק אופיס', async () => {
  const APP = 'Mozilla/5.0 (Linux; Android 15; SM-S901B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.0';
  const { ctx, page, errors } = await newPage({ userAgent: APP, viewport: { width: 1366, height: 900 }, init: () => { window.YamApp = { appInfo: () => '{"selfUpdate":true,"ver":"2.0","model":"SM-S901B"}', installUpdate() {} }; } });
  const st = async (err) => page.evaluate((err) => { sb = { rpc: () => Promise.resolve({}) }; document.querySelectorAll('.nu66').forEach((e) => e.remove()); openNatUpd66(); yamNat66('update', /^(http_|timeout)/.test(err) ? 'download' : 'install', 50, '2.2'); yamNat66('update', 'error', 0, err);
    const b = document.querySelector('#nuAlt66'); return { shown: !b.hidden, href: (b.querySelector('a.apkdl53') || {}).href || '', copy: !!b.querySelector('#nuCopy66') }; }, err);
  const inst = await st('Invalid install mode: -1');
  assert(inst.shown && /\/download\/yamshopping\.apk$/.test(inst.href) && !inst.copy, 'Invalid install mode — אין כפתור הורדה בדפדפן: ' + JSON.stringify(inst));
  const flt = await st('http_418');
  assert(flt.shown && flt.copy, 'סינון — אין כפתורים: ' + JSON.stringify(flt));
  const net = await st('timeout');
  assert(!net.shown, 'בעיית אינטרנט — לא צריך כפתורים');
  if (process.env.SHOTS) { await page.setViewportSize({ width: 412, height: 860 }); await st('Invalid install mode: -1'); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector('#nuAlt66').scrollIntoView({ block: 'end' })); await page.screenshot({ path: process.env.SHOTS + '/1-טלפון-שלא-נותן-להתקין.png' });
    await st('http_418'); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector('#nuAlt66').scrollIntoView({ block: 'end' })); await page.screenshot({ path: process.env.SHOTS + '/2-סינון-עצר-את-ההורדה.png' }); await page.setViewportSize({ width: 1366, height: 900 }); }
  const at = (m) => new Date(Date.now() - m * 6e4).toISOString(), r = (id, m, o) => Object.assign({ id, at: at(m), user_id: 'u1', name: 'יוסי', email: 'y@x.com', ip: '1.2.3.4', app_ver: '2.1', target_ver: '2.2', err: 'http_418', net: 'wifi', device: 'SM-X110 · Android 16' }, o);
  const D = { 'rpc:staff_app_update_errors': [r(1, 1), r(2, 2), r(3, 3), r(4, 300, { user_id: 'u2', app_ver: '2.0', err: 'install_ex: Invalid install mode: -1', net: 'cellular', device: 'SM-S901B · Android 15' })] };
  await page.evaluate((D) => { document.querySelector('.sheet-close, [data-close]')?.click(); sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('guests'); }, D);
  await page.waitForTimeout(600);
  const t = await page.evaluate(() => ({ rows: document.querySelectorAll('#upf61 tbody tr').length, txt: document.querySelector('#upf61').innerText }));
  assert(t.rows === 2 && /× 3 ניסיונות/.test(t.txt), 'שורות כפולות לא אוחדו: ' + t.rows + ' ' + t.txt.slice(0, 300));
  if (process.env.SHOTS) { await page.locator('#upf61').screenshot({ path: process.env.SHOTS + '/3-בק-אופיס-שורות-מאוחדות.png' });
 }
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📦 2.3: קובץ העדכון נשמר באפליקציה — להתקין/לשתף/לשמור בהורדות/למחוק, ובחירה "רק להוריד"', async () => {
  const APP = 'Mozilla/5.0 (Linux; Android 14; SM-S901B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.3';
  const { ctx, page, errors } = await newPage({ userAgent: APP, scale: process.env.SHOTS ? 2 : 1, init: () => {
    window.__calls = []; window.__file = '';
    window.YamApp = { appInfo: () => '{"selfUpdate":true,"ver":"2.3","model":"SM-S901B","savedUpd":true,"installWays":["auto","system"]}',
      installUpdate() { __calls.push('auto'); }, installUpdateWith(w) { __calls.push(w); }, savedUpdate: () => __file,
      savedUpdateDo(w) { __calls.push('do:' + w); if (w === 'delete') { __file = ''; yamNat66('update', 'deleted', 100, ''); } } }; } });
  const shot = async (n) => { if (process.env.SHOTS) { await page.evaluate(() => document.querySelector('#flash').classList.remove('show')); await page.waitForTimeout(400); await page.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
  // לא היה קובץ — אין תיבה; בהגדרה "רק להוריד" הכפתור מוריד בלי להתקין
  await page.evaluate(() => openNatUpd66());
  assert(await page.locator('.saved66').isHidden(), 'אין קובץ — לא צריך תיבה');
  // ⚙️ הגדרות ← האפליקציה ← עדכוני האפליקציה: בוחרים "רק להוריד את הקובץ"
  await page.evaluate(() => { document.querySelector('.sheet-close, [data-close]')?.click(); document.querySelector('#btnMenu').click(); }); await page.waitForTimeout(300);
  await page.locator('#r2s4 [data-r2s="upd"]').click(); await page.waitForTimeout(300);
  assert(await page.locator('input[name="updWay66"]').count() === 3, 'בהגדרות לא מופיעות 3 הדרכים לעדכן (רגיל, מסך אנדרואיד, רק להוריד)');
  await shot('1-הגדרות-איך-לעדכן');
  await page.locator('input[name="updWay66"][value="keep"]').check();
  await page.evaluate(() => { document.querySelector('.sheet-close, [data-close]')?.click(); openNatUpd66(); });
  assert(/להוריד את הקובץ/.test(await page.locator('#nuGo66').innerText()), 'הכפתור לא השתנה ל"להוריד את הקובץ"');
  await page.locator('#nuGo66').click();
  assert((await page.evaluate(() => __calls)).includes('keep'), 'לא ביקש רק להוריד');
  // הקובץ ירד ונשמר
  await page.evaluate(() => { __file = JSON.stringify({ ver: '2.3', code: 14, size: 2202009, time: Date.now() }); yamNat66('update', 'saved', 100, '2.3'); });
  assert(await page.locator('.saved66').isVisible(), 'הקובץ השמור לא מוצג');
  await page.evaluate(() => document.querySelector('.saved66').scrollIntoView({ block: 'center' }));
  await shot('2-הקובץ-ירד-ונשמר');
  for (const w of ['install', 'share', 'downloads']) await page.locator('[data-sv66="' + w + '"]').click();
  // טלפון עם סינון: ההתקנה נכשלה, הקובץ נשאר
  await page.evaluate(() => { document.querySelector('.sheet-close, [data-close]')?.click(); prefs.updWay66 = 'auto'; openNatUpd66(); yamNat66('update', 'install', 100, '2.3'); yamNat66('update', 'error', 0, 'install_2: INSTALL_FAILED_USER_RESTRICTED'); });
  assert(await page.locator('.saved66').isVisible() && await page.locator('#nuAlt66').isHidden(), 'אחרי כישלון — הקובץ השמור לא מוצג (או שמופיע שוב "להוריד בדפדפן")');
  await page.evaluate(() => document.querySelector('#nuSt66').scrollIntoView({ block: 'start' }));
  await shot('3-הטלפון-לא-התקין-הקובץ-שמור');
  // ⚙️ ← עדכוני האפליקציה
  await page.evaluate(() => { document.querySelector('.sheet-close, [data-close]')?.click(); openAppUpd66(); });
  assert(await page.locator('.saved66').isVisible(), 'בהגדרות — הקובץ השמור לא מוצג');
  await shot('4-הגדרות-עדכוני-האפליקציה');
  await page.locator('[data-sv66="delete"]').click(); await page.locator('[data-sv66="delete"]').click();
  assert(await page.locator('.saved66').isHidden(), 'אחרי מחיקה — התיבה נשארה');
  if (process.env.SHOTS) { await page.evaluate(() => { document.body.classList.add('dark'); __file = JSON.stringify({ ver: '2.3', code: 14, size: 2202009, time: Date.now() }); document.querySelector('.sheet-close, [data-close]')?.click(); openAppUpd66(); }); await shot('5-מצב-כהה'); }
  const calls = await page.evaluate(() => __calls);
  assert(['do:install', 'do:share', 'do:downloads', 'do:delete'].every((c) => calls.includes(c)), 'פעולות חסרות: ' + calls);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💥 קריסה ותקיעה של האפליקציה (YamApp.lastCrash) נשלחות ליומן התקלות בפתיחה הבאה', async () => {
  const APP = 'Mozilla/5.0 (Linux; Android 14; SM-S901B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.2';
  const { ctx, page } = await newPage({ userAgent: APP, init: () => { window.__crashCalls = []; const q = [{ msg: '💥 האפליקציה נסגרה בגלל תקלה: IllegalStateException', where: 'Updater.run:42 · thread main', at: 1 }, { msg: '🧊 האפליקציה נתקעה ולא הגיבה (ANR) — ברקע', where: 'anr · CheckJob.run:120', at: 2 }]; window.YamApp = { lastCrash: () => (q.length ? JSON.stringify(q.shift()) : '') }; } });
  await page.evaluate(() => { sb = { rpc: (n, a) => { if (n === 'log_client_error') window.__crashCalls.push(a); return Promise.resolve({}); } }; });
  await page.waitForTimeout(5000);
  const c = await page.evaluate(() => window.__crashCalls.find((a) => /^native · /.test(a.p_src)) || null);
  assert(c && /IllegalStateException/.test(c.p_msg) && c.p_app === '2.2' && /SM-S901B/.test(c.p_device), 'הקריסה לא נשלחה: ' + JSON.stringify(c));
  // 2.3: כמה תקלות ממתינות — כולן נשלחות (גם "האפליקציה נתקעה")
  assert(await page.evaluate(() => window.__crashCalls.some((a) => /ANR/.test(a.p_msg) && /CheckJob/.test(a.p_src))), 'התקלה השנייה (ANR) לא נשלחה');
  await ctx.close();
});

await test('🎤 הקלטה דרך האתר: מיקרופון ששולח שקט מוחלט (שיאומי) — מתחיל מחדש בלי סינון רעשים ומצליח', async () => {
  const APP = 'Mozilla/5.0 (Linux; Android 12; F22 Pro Build/SP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.3';
  const { ctx, page, errors } = await newPage({ userAgent: APP, init: () => {
    window.YamApp = { appInfo: () => '{"ver":"2.3"}', speechStart: (id) => setTimeout(() => window.__yamSR(id, 'error', 'service-not-allowed'), 50), speechStop() {}, speechAbort() {} };
    window.__gum = [];
    navigator.mediaDevices.getUserMedia = async (c) => { window.__gum.push(c.audio && c.audio.echoCancellation);
      const ac = new AudioContext(), dst = ac.createMediaStreamDestination();
      if (c.audio && c.audio.echoCancellation === false) { const o = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0.5; o.connect(g); g.connect(dst); o.start(); o.stop(ac.currentTime + 1); }
      return dst.stream; };
  } });
  const r = await page.evaluate(async () => {
    const calls = []; sb = { rpc: (n, a) => { if (n === 'log_client_error') calls.push(a.p_msg); return Promise.resolve({}); }, functions: { invoke: (n, o) => Promise.resolve({ data: { transcript: 'חלב לחם' }, error: null }) } };
    authUser = { id: 'u1', email: 'u@example.com' };
    const rec = new webkitSpeechRecognition(); let text = '', err = '';
    rec.onresult = (e) => { text = e.results[0][0].transcript; }; rec.onerror = (e) => { err = e.error; };
    rec.start();
    for (let k = 0; k < 120 && !text && !err; k++) await new Promise((res) => setTimeout(res, 100));
    return { text, err, gum: window.__gum, raw: localStorage.getItem('yam_sr_raw'), calls };
  });
  assert(r.text === 'חלב לחם', 'לא הגיע תמלול: ' + JSON.stringify(r));
  assert(r.gum.length === 2 && r.gum[0] === true && r.gum[1] === false && r.raw === '1', 'לא ניסה שוב בלי סינון: ' + JSON.stringify(r));
  assert(r.calls.some((m) => /שקט מוחלט/.test(m)) && r.calls.some((m) => /עובד בלי סינון/.test(m)), 'לא נרשם ביומן: ' + JSON.stringify(r.calls));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🎤 הקלטה דרך האתר: דיבור חלש (F22 Pro, 2.3.1) נשלח לפענוח ומוגבר, וה"בלי סינון" הישן מתאפס פעם אחת', async () => {
  const APP = 'Mozilla/5.0 (Linux; Android 12; F22 Pro Build/SP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.3.1';
  const { ctx, page, errors } = await newPage({ userAgent: APP, init: () => {
    localStorage.setItem('yam_sr_raw', '1');
    window.YamApp = { appInfo: () => '{"ver":"2.3.1"}', speechStart: (id) => setTimeout(() => window.__yamSR(id, 'error', 'service-not-allowed'), 50), speechStop() {}, speechAbort() {} };
    window.__gum = [];
    // שקט בהתחלה, ואז "דיבור" חלש מאוד (עוצמה ~0.007, מתחת לסף הרגיל 0.012) — כמו במיקרופון בלי הגברה
    navigator.mediaDevices.getUserMedia = async (c) => { window.__gum.push(c.audio && c.audio.echoCancellation);
      const ac = new AudioContext(), dst = ac.createMediaStreamDestination(), o = ac.createOscillator(), g = ac.createGain();
      g.gain.value = 0.01; o.connect(g); g.connect(dst); o.start(ac.currentTime + 0.8); o.stop(ac.currentTime + 2.5); return dst.stream; };
  } });
  const r = await page.evaluate(async () => {
    const calls = []; let mx = 0;
    sb = { rpc: (n, a) => { if (n === 'log_client_error') calls.push(a.p_msg); return Promise.resolve({}); }, functions: { invoke: (n, o) => {
      const b = atob(o.body.transcribe.audio.split(',')[1]); for (let i = 44; i + 1 < b.length; i += 2) { let v = b.charCodeAt(i) | (b.charCodeAt(i + 1) << 8); if (v > 32767) v -= 65536; mx = Math.max(mx, Math.abs(v)); }
      return Promise.resolve({ data: { transcript: 'קילו מלפפון' }, error: null }); } } };
    authUser = { id: 'u1', email: 'u@example.com' };
    const rec = new webkitSpeechRecognition(); let text = '', err = '';
    rec.onresult = (e) => { text = e.results[0][0].transcript; }; rec.onerror = (e) => { err = e.error; };
    rec.start();
    for (let k = 0; k < 140 && !text && !err; k++) await new Promise((res) => setTimeout(res, 100));
    return { text, err, gum: window.__gum, raw: localStorage.getItem('yam_sr_raw'), reset: localStorage.getItem('yam_sr_raw231'), mx, calls };
  });
  assert(r.text === 'קילו מלפפון', 'דיבור חלש לא נשלח לפענוח: ' + JSON.stringify(r));
  assert(r.gum[0] === true && r.raw === null && r.reset === '1', 'ה"בלי סינון" הישן לא התאפס: ' + JSON.stringify(r));
  assert(r.mx > 8000, 'ההקלטה לא הוגברה לפני השליחה: ' + r.mx);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('⚖️ "קילו מלפפון", "חצי קילו עגבניות", "קילו וחצי", "300 גרם" — נכנס כמוצר + משקל (בהקלדה ובקול), ופריט ישן מתוקן', async () => {
  const { ctx, page, errors } = await newPage();
  const said = async (t) => page.evaluate(async (t) => { curList().items = []; document.querySelector('#inText').value = t; sendCurrent(); await new Promise((r) => setTimeout(r, 300)); return curList().items.map((i) => i.n + '×' + i.q).join('|'); }, t);
  const voice = (t) => page.evaluate((t) => voiceItems45(t).map((i) => i.name + '×' + i.qty).join('|'), t);
  const want = {
    'קילו מלפפון': 'מלפפונים×1 ק״ג', 'חצי קילו מלפפונים': 'מלפפונים×0.5 ק״ג', 'מלפפונים חצי קילו': 'מלפפונים×0.5 ק״ג', 'קילו וחצי בננות': 'בננות×1.5 ק״ג',
    'שני קילו תפוחי אדמה': 'תפוחי אדמה×2 ק״ג', 'רבע קילו בשר טחון': 'בשר טחון×0.25 ק״ג', 'שניים וחצי קילו תפוזים': 'תפוזים×2.5 ק״ג', 'ק"ג מלפפון': 'מלפפונים×1 ק״ג',
    '300 גרם גבינה צהובה': 'גבינה צהובה×300 גרם', 'שלוש מאות גרם פסטרמה': 'פסטרמה×300 גרם', 'קילו עגבניות וחצי קילו מלפפונים': 'עגבניות×1 ק״ג|מלפפונים×0.5 ק״ג',
    'חלב, קילו מלפפון, לחם': 'חלב×|מלפפונים×1 ק״ג|לחם×', '3 מלפפונים': 'מלפפונים×3', 'חצי עוף': 'חצי עוף×',
  };
  for (const [t, w] of Object.entries(want)) { const r = await said(t); assert(r === w, 'הקלדה "' + t + '": ' + r); }
  let v = await voice('קילו מלפפון חצי קילו עגבניות חלב');
  assert(/מלפפונים×1 ק״ג/.test(v) && /עגבניות×0\.5 ק״ג/.test(v) && /חלב×/.test(v), 'בקול: ' + v);
  // הכמות מחושבת לפי משקל (המחיר בסל): 0.5 ק״ג = חצי קילו
  const kp = await page.evaluate(() => [weighParam({ n: 'מלפפונים', q: '0.5 ק״ג' }), weighParam({ n: 'עגבניות', q: '1.5 ק״ג' })]);
  assert(kp[0] === '*0.5k' && kp[1] === '*1.5k', 'המשקל לא נשלח לחישוב המחיר: ' + kp);
  // פריט שנכנס לפני התיקון בשם "קילו מלפפון" — מתוקן לשם המוצר + 1 ק״ג
  const fixed = await page.evaluate(() => { curList().items = [{ id: 'x1', n: 'קילו מלפפון', q: '', c: 'אחר', e: '', done: false, ts: 1 }, { id: 'x2', n: 'חצי קילו עגבניות', q: '', c: 'אחר', e: '', done: false, ts: 1 }]; fixWeighNames(); return curList().items.map((i) => i.n + '×' + i.q + (i.ts > 1 ? '✓' : '')).join('|'); });
  assert(fixed === 'מלפפונים×1 ק״ג✓|עגבניות×0.5 ק״ג✓', 'פריט ישן לא תוקן: ' + fixed);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('הצהרת נגישות קיימת ומקושרת', async () => {
  const { ctx, page } = await newPage();
  const r = await page.evaluate(async () => ({ link: !!document.querySelector('a[href="accessibility.html"]'), page: (await fetch('accessibility.html')).ok }));
  assert(r.page, 'אין דף הצהרת נגישות'); assert(r.link, 'אין קישור להצהרה');
  await ctx.close();
});

await test('🎬 פרסומת וידאו: מתנגנת בלי קול, כפתור קול, גיבוי כשהסרטון נחסם, רק מהאחסון שלנו, והעלאה בבק אופיס', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  const V = 'https://ygyfodxfbebnkwdcbjrp.supabase.co/storage/v1/object/public/ad-videos/1729-ab12cd.mp4';
  const ad = (id, video) => ({ id, title: 'סרטון', placement: 'side', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', emoji: '🥛', theme: 'blue', video, views: 0, clicks: 0 });
  const r = await page.evaluate(async ([A]) => {
    sb = __stub({ ads: A }); applyConfig('ads', { audience: 'all', house: true }); myRole = null; authUser = { id: 'u', email: 'u@x.com', email_confirmed_at: 'x' };
    hideAds(); await loadAds(true); const v = document.querySelector('#ybSide video');
    const o = { v: !!v, muted: v && v.muted, auto: v && v.autoplay, loop: v && v.loop };
    await new Promise((res) => setTimeout(res, 800)); // הכתובת חסומה בבדיקה — כמו סינון שחוסם וידאו
    o.fail = !!document.querySelector('#ybSide .ybvid.fail'); o.fb = !!document.querySelector('#ybSide .ybvfb .ybhero');
    const w = document.querySelector('#ybSide .ybvid'); w.classList.remove('fail'); const b = w.querySelector('[data-adsnd]'); b.click(); o.unmuted = !w.querySelector('video').muted && b.textContent === '🔊'; b.click(); o.remuted = w.querySelector('video').muted;
    return o; }, [[ad('v1', V)]]);
  assert(r.v && r.muted && r.auto && r.loop, 'הסרטון לא מתנגן בלי קול בלולאה: ' + JSON.stringify(r));
  assert(r.fail && r.fb, 'סרטון שנחסם לא מוחלף באימוג\'י: ' + JSON.stringify(r));
  assert(r.unmuted && r.remuted, 'כפתור הקול לא עובד: ' + JSON.stringify(r));
  const foreign = await page.evaluate(async ([A]) => { sb = __stub({ ads: A }); hideAds(); await loadAds(true); return document.querySelectorAll('#ybSide video').length; }, [[ad('v2', 'https://evil.example.com/x.mp4')]]);
  assert(foreign === 0, 'וידאו מכתובת זרה הוצג');
  await page.evaluate(([A]) => { sb = __stub({ ads: A }); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('ads'); }, [[ad('v1', V)]]);
  await page.waitForTimeout(700);
  const bo = await page.evaluate(() => { const i = document.querySelector('#adVidFile'); document.querySelector('[data-act=edit]').click(); return { acc: i && i.accept, info: document.querySelector('#adVidInfo').textContent, pill: document.querySelector('#boMain').textContent.includes('🎬 וידאו'), prev: !!document.querySelector('#ybPreview video') }; });
  assert(bo.acc === 'video/mp4,video/webm' && bo.info.includes('1729-ab12cd.mp4') && bo.pill && bo.prev, 'בק אופיס: ' + JSON.stringify(bo));
  // העלאה שנכשלה (למשל לפני שהורץ קוד ה-SQL): ההסבר נשאר על המסך ולא נעלם אחרי שנייה
  await page.evaluate(() => { document.querySelector('#adCancel').click(); sb.storage = { from: () => ({ upload: async () => ({ data: null, error: { message: 'Bucket not found' } }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) }; });
  await page.setInputFiles('#adVidFile', { name: 'ad.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not really a video') });
  await page.waitForTimeout(1500);
  const fail = await page.evaluate(() => document.querySelector('#adVidInfo').textContent);
  assert(fail.includes('SQL') && fail.includes('Bucket not found'), 'שגיאת העלאה לא מוסברת: ' + fail);
  // העלאה לפרסומת חדשה: כתוב בבירור שעוד צריך ללחוץ "פרסום" (אחרת הסרטון נעלם ברענון)
  await page.evaluate(() => { const ok = { upload: async () => ({ data: {}, error: null }), getPublicUrl: (n) => ({ data: { publicUrl: 'https://ygyfodxfbebnkwdcbjrp.supabase.co/storage/v1/object/public/' + window.__bucket + '/' + n } }) };
    const calls = window.__vidCalls = []; const from0 = sb.from; sb.storage = { from: (b) => { window.__bucket = b; return ok; } };
    sb.from = (t) => t === 'ads' ? { update: (v) => ({ eq: (c, id) => { calls.push([v, id]); return Promise.resolve({ error: null }); } }) } : from0(t); });
  await page.setInputFiles('#adVidFile', { name: 'ad.webm', mimeType: 'video/webm', buffer: Buffer.from('x') });
  await page.waitForTimeout(1500);
  const fresh = await page.evaluate(() => ({ info: document.querySelector('#adVidInfo').textContent, calls: window.__vidCalls.length, kept: document.querySelector('#adVidFile').files.length }));
  assert(fresh.info.includes('עוד לא נשמר') && fresh.info.includes('ad.webm') && fresh.calls === 0, 'פרסומת חדשה: ' + JSON.stringify(fresh));
  assert(fresh.kept === 1, 'שדה בחירת הקובץ התאפס אחרי העלאה מוצלחת (נראה כאילו לא נבחר קובץ)');
  // קובץ MOV מאייפון: הסבר שנשאר על המסך
  await page.setInputFiles('#adVidFile', { name: 'clip.mov', mimeType: 'video/quicktime', buffer: Buffer.from('x') });
  await page.waitForTimeout(300);
  const mov = await page.evaluate(() => document.querySelector('#adVidInfo').textContent);
  assert(mov.includes('clip.mov') && mov.includes('MP4'), 'קובץ MOV: ' + mov);
  // מחשב שלא מוסר את סוג הקובץ: לפי הסיומת .mp4
  await page.evaluate(() => document.querySelector('#adCancel').click());
  await page.setInputFiles('#adVidFile', { name: '770.mp4', mimeType: '', buffer: Buffer.from('x') });
  await page.waitForTimeout(1500);
  const noType = await page.evaluate(() => document.querySelector('#adVidInfo').textContent);
  assert(noType.includes('770.mp4') && noType.includes('עוד לא נשמר'), 'קובץ בלי סוג: ' + noType);
  // העלאה בעריכת פרסומת קיימת: הסרטון נשמר בה מיד, בלי ללחוץ על שמירה
  await page.evaluate(() => document.querySelector('[data-act=edit]').click());
  await page.setInputFiles('#adVidFile', { name: 'ad.webm', mimeType: 'video/webm', buffer: Buffer.from('x') });
  await page.waitForTimeout(1500);
  const saved = await page.evaluate(() => window.__vidCalls);
  assert(saved.length === 1 && saved[0][1] === 'v1' && /\/public\/clips\/\d+-[a-z0-9]+\.webm$/.test(saved[0][0].video), 'הסרטון לא נשמר מיד בפרסומת: ' + JSON.stringify(saved));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🎬 סרטון שחוסם פרסומות / סינון חוסמים בטעינה ישירה — מתנגן בדרך עקיפה (מורידים ומנגנים מהזיכרון)', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  const WEBM = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAREEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggQu7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECPQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYj9vPNPTQA5/5yBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAJiWgDgibCBQLqBQJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBzc9ZjwItjxYj9vPNPTQA5/2fIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVCieeBAKPEgQAAgNADAJ0BKkAAQAAARwiFhYiFhIgCAgJ1qgP4A/oCBxpGRgFwx0hLxAD+/W7z/+OZNzDE/45t//FhPA4oyP/xUQCjloEAKADRAQABEBAAGAAYWC/0AAiOgACjloEAUADRAQABEBAAGAAYWC/0AAiOgACjloEAeADRAQABEBAAGAAYWC/0AAiOgACjloEAoADRAQABEBAAGAAYWC/0AAiOgACjloEAyADRAQABEBAAGAAYWC/0AAiOgACjloEA8ADRAQABEBAAGAAYWC/0AAiOgACjloEBGADRAQABEBAUYABhYL/QACI6AACjloEBQADRAQABEBAAGAAYWC/0AAiOgACjloEBaADRAQABEBAAGAAYWC/0AAiOgACjloEBkADRAQABEBAAGAAYWC/0AAiOgACjloEBuADRAQABEBAAGAAYWC/0AAiOgACjloEB4ADRAQABEBAAGAAYWC/0AAiOgACjloECCADRAQABEBAAGAAYWC/0AAiOgACjloECMADRAQABEBAAGAAYWC/0AAiOgACjloECWADRAQABEBAAGAAYWC/0AAiOgACjloECgADRAQABEBAAGAAYWC/0AAiOgACjloECqADRAQABEBAAGAAYWC/0AAiOgACjloEC0ADRAQABEBAUYABhYL/QACI6AACjloEC+ADRAQABEBAAGAAYWC/0AAiOgACjloEDIADRAQABEBAAGAAYWC/0AAiOgACjloEDSADRAQABEBAAGAAYWC/0AAiOgACjloEDcADRAQABEBAAGAAYWC/0AAiOgACjloEDmADRAQABEBAAGAAYWC/0AAiOgACjloEDwADRAQABEBAAGAAYWC/0AAiOgAAcU7trkbuPs4EAt4r3gQHxggGf8IED', 'base64');
  // כמו בדפדפן של בעל האתר: טעינת וידאו ישירה נחסמת, הורדה רגילה של הקובץ עוברת
  await page.route(/\/m\/c\/1729-ab12cd\.webm$/, (r) => r.request().resourceType() === 'media' ? r.abort('blockedbyclient') : r.fulfill({ body: WEBM, contentType: 'video/webm', headers: { 'access-control-allow-origin': '*' } }));
  const V = 'https://ygyfodxfbebnkwdcbjrp.supabase.co/storage/v1/object/public/clips/1729-ab12cd.webm';
  const r = await page.evaluate(async (V) => {
    sb = __stub({ ads: [{ id: 'v1', title: 'סרטון', placement: 'side', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', emoji: '🥛', theme: 'blue', video: V, views: 0, clicks: 0 }] });
    applyConfig('ads', { audience: 'all', house: true }); myRole = null; authUser = { id: 'u', email: 'u@x.com', email_confirmed_at: 'x' };
    hideAds(); await loadAds(true); await new Promise((res) => setTimeout(res, 2500));
    const v = document.querySelector('#ybSide video'), w = document.querySelector('#ybSide .ybvid');
    return { first: v && v.dataset.orig, src: v && v.src.slice(0, 5), fail: w && w.classList.contains('fail'), ready: v && v.readyState, err: v && v.error && v.error.code }; }, V);
  assert(r.src === 'blob:' && !r.fail && r.ready >= 1, 'הסרטון לא התנגן בדרך העקיפה: ' + JSON.stringify(r));
  assert(r.first === '/m/c/1729-ab12cd.webm', 'הסרטון לא נטען דרך הכתובת של האתר עצמו (חוסמי פרסומות חוסמים את Supabase): ' + JSON.stringify(r));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📢 פרסומות: מי רואה (כולם / רק מנהלים / אף אחד), מידות למפרסמים, ופרסומת כבויה לא מוצגת', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  const ADS = [{ id: 'a1', title: 'פעילה', placement: 'banner', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 },
    { id: 'a2', title: 'כבויה', placement: 'banner', close_after: 0, active: false, image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 },
    { id: 'a3', title: 'הסתיימה', placement: 'banner', close_after: 0, active: true, ends_at: '2020-01-01T00:00:00Z', image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 }];
  await page.evaluate((A) => { sb = __stub({ ads: A }); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; }, ADS);
  await page.evaluate(() => openBO('ads')); await page.waitForTimeout(700);
  const bo = await page.evaluate(() => ({ radios: document.querySelectorAll('#adAud input[name=adAud]').length, t: document.querySelector('#boMain').textContent }));
  assert(bo.radios === 3, 'אין בחירה מי רואה פרסומות: ' + bo.radios);
  assert(bo.t.includes('1080×1080') && bo.t.includes('300×300'), 'אין מידות למפרסמים');
  const shown = async (aud, admin) => page.evaluate(async ([aud, admin]) => {
    document.querySelector('#bo').classList.add('hidden'); applyConfig('ads', { audience: aud }); myRole = admin ? 'admin' : null;
    authUser = { id: 'u', email: admin ? 'owner@x.com' : 'u@x.com', email_confirmed_at: 'x', app_metadata: admin ? { yam_owner: true } : {} };
    hideAds(); await loadAds(true); const b = document.querySelector('#ybTop'); return b.hidden ? '' : b.textContent; }, [aud, admin]);
  const all = await shown('all', false);
  assert(all.includes('פעילה') && !all.includes('כבויה') && !all.includes('הסתיימה'), 'כולם: ' + all);
  assert((await shown('none', true)) === '', 'אף אחד: מנהל עדיין רואה פרסומת');
  assert((await shown('admins', false)) === '', 'רק מנהלים: משתמש רגיל רואה פרסומת');
  assert((await shown('admins', true)).includes('פעילה'), 'רק מנהלים: המנהל לא רואה');
  // פרסומת חדשה מגיעה גם למי שהאתר פתוח אצלו מזמן: כשחוזרים לאתר טוענים שוב
  const fresh = await page.evaluate(async () => { document.querySelector('#bo').classList.add('hidden'); applyConfig('ads', { audience: 'all' }); myRole = null; authUser = { id: 'u', email: 'u@x.com', email_confirmed_at: 'x' };
    sb = __stub({ ads: [{ id: 'n1', title: 'חדשה', placement: 'banner', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 }] });
    adsLoadedAt = Date.now() - 11 * 60000; refreshAds(); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('#ybTop').textContent; });
  assert(fresh.includes('חדשה'), 'פרסומת חדשה לא נטענה כשחוזרים לאתר: ' + fresh);
  // פופאפ שנחסם בגלל חלון אחר פתוח (עדכון / היכרות) מחכה ומופיע כשהמסך מתפנה — לא מוותר
  const pop = await page.evaluate(async () => { applyConfig('ads', { audience: 'all', freq: 'load' }); adShownThisLoad = false;
    sb = __stub({ ads: [{ id: 'p1', title: 'פופ', placement: 'popup', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 }] });
    openSheet('בדיקה', '<p>x</p>'); await loadAds(); await new Promise((r) => setTimeout(r, 3500)); const blocked = !document.querySelector('#ybPop').hidden;
    closeSheet(); await new Promise((r) => setTimeout(r, 3500)); const shown = !document.querySelector('#ybPop').hidden; closeAdPop(); return { blocked, shown }; });
  assert(!pop.blocked && pop.shown, 'פופאפ: ' + JSON.stringify(pop));
  // פרסומת קבועה בצד: "המבצע שלכם כאן" כשאין פרסומת צד, פרסומת צד אמיתית (אימוג'י בלי תמונה) כשיש, וכלום כשהמנהל כיבה
  const side = async (ads, house) => page.evaluate(async ([ads, house]) => {
    sb = __stub({ ads }); applyConfig('ads', { audience: 'all', house }); myRole = null; authUser = { id: 'u', email: 'u@x.com', email_confirmed_at: 'x' };
    hideAds(); await loadAds(true); const s = document.querySelector('#ybSide'), r = s.getBoundingClientRect();
    const body = s.querySelector('.ybsBody'), tab = s.querySelector('.ybsTab'), tr = tab ? tab.getBoundingClientRect() : {};
    return { hidden: s.hidden, t: s.textContent, hero: (s.querySelector('.ybhero') || {}).className || '', left: r.left, right: r.right, vw: innerWidth,
      bodyShown: !!(body && body.offsetParent), tabW: tr.width || 0, tabLeft: tr.left || 0, appLeft: document.querySelector('.app').getBoundingClientRect().left }; }, [ads, house]);
  const h = await side([], true);
  assert(!h.hidden && h.t.includes('המבצע שלכם כאן'), 'אין "המבצע שלכם כאן" בצד: ' + JSON.stringify(h));
  // גם במחשב: לשונית קטנה בקצה האתר (הפרסומת סגורה ולא מכסה את האתר עד שלוחצים)
  assert(!h.bodyShown && h.tabW > 0 && h.tabW <= 32 && Math.abs(h.tabLeft - h.appLeft) <= 2 && h.right <= h.vw, 'הפרסומת בצד לא מוצגת כלשונית סגורה בקצה האתר: ' + JSON.stringify(h));
  const sd = await side([{ id: 's1', title: 'חלב בחצי מחיר', placement: 'side', emoji: '🥛', theme: 'blue', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '' }], true);
  assert(sd.t.includes('חלב בחצי מחיר') && !sd.t.includes('המבצע שלכם כאן') && sd.hero.includes('t-blue'), 'פרסומת הצד לא הוצגה: ' + JSON.stringify(sd));
  assert((await side([], false)).hidden, 'הצד לא ריק כשהמנהל כיבה');
  // תדירות: פעם ביום / בכל כניסה / בכל ריענון
  const again = async (freq) => page.evaluate(async (freq) => {
    applyConfig('ads', { audience: 'all', freq }); localStorage.removeItem('yamh_ads_seen'); sessionStorage.clear(); adLoadSeen.clear();
    markAdSeen('a1', 'ban'); const day = adSeenToday('a1', 'ban'); adLoadSeen.clear(); return [day, adSeenToday('a1', 'ban')]; }, freq);
  assert(JSON.stringify(await again('day')) === '[true,true]', 'פעם ביום: הבאנר חוזר אחרי ריענון');
  assert(JSON.stringify(await again('session')) === '[true,true]', 'בכל כניסה: הבאנר חוזר באותה כניסה');
  assert(JSON.stringify(await again('load')) === '[true,false]', 'בכל ריענון: הבאנר לא חוזר אחרי ריענון');
  const fs2 = await page.evaluate(async () => { authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('ads'); await new Promise((r) => setTimeout(r, 700)); return document.querySelectorAll('#adFreqSel option').length; });
  assert(fs2 === 3, 'אין בחירת תדירות בבק אופיס');
  // תדירות לכל פרסומת בנפרד: אחת "בכל כניסה" ואחת "בכל ריענון" — הראשונה לא חוזרת בריענון (באג: הכל הוצג בכל ריענון)
  const per = await page.evaluate(() => {
    applyConfig('ads', { audience: 'all', freq: 'day' }); localStorage.removeItem('yamh_ads_seen'); sessionStorage.clear(); adLoadSeen.clear();
    adsCache = [{ id: 'p1', placement: 'popup', freq: 'session' }, { id: 'p2', placement: 'popup', freq: 'load' }, { id: 'p3', placement: 'popup', freq: '' }];
    markAdSeen('p1', 'pop'); markAdSeen('p2', 'pop'); markAdSeen('p3', 'pop'); adLoadSeen.clear(); // ריענון
    const r = { s: adSeenToday('p1', 'pop'), l: adSeenToday('p2', 'pop'), d: adSeenToday('p3', 'pop'), dayStored: !!adSeenMap()['pop:p3'], sessStored: sessionStorage.getItem('yamh_ad_pop:p1') === '1' };
    adsCache = []; return r; });
  assert(per.s && !per.l && per.d && per.dayStored && per.sessStored, 'תדירות לכל פרסומת: ' + JSON.stringify(per));
  const form = await page.evaluate(async () => { const o = document.querySelectorAll('#adFreqOne option').length; document.querySelector('#adFreqOne').value = 'load';
    let sent = null; const from0 = sb.from; sb.from = (t) => t === 'ads' ? { insert: (v) => { sent = v; return Promise.resolve({ error: null }); }, select: () => from0(t).select() } : from0(t);
    document.querySelector('#adTitle').value = 'בדיקה'; document.querySelector('#adSave').click(); await new Promise((r) => setTimeout(r, 300)); sb.from = from0; return { o, freq: sent && sent.freq }; });
  assert(form.o === 4 && form.freq === 'load', 'בחירת תדירות לפרסומת בטופס: ' + JSON.stringify(form));
  // 📄 פרסומת לכל דף: אחת ברשימה ואחת בהיסטוריה — כל אחת בדף שלה; 👁️ "רק מנהלים" לפרסומת אחת לא מסתיר את האחרות
  const pages = await page.evaluate(async () => {
    document.querySelector('#bo').classList.add('hidden'); applyConfig('ads', { audience: 'all', freq: 'load' }); myRole = null; authUser = { id: 'u', email: 'u@x.com', email_confirmed_at: 'x' };
    const B = (id, title, pg, aud) => ({ id, title, placement: 'banner', page: pg, audience: aud || '', close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 });
    sb = __stub({ ads: [B('bl', 'ברשימה', 'list'), B('bh', 'בהיסטוריה', 'hist'), B('ba', 'רק למנהלים', '', 'admins')] });
    setTab('list'); hideAds(); await loadAds(true); const onList = document.querySelector('#ybTop').textContent;
    setTab('hist'); const onHist = document.querySelector('#ybTop').textContent;
    setTab('prices'); const onPrices = document.querySelector('#ybTop').hidden;
    const ids = adsCache.map((a) => a.id).join(','); setTab('list'); return { onList, onHist, onPrices, ids }; });
  assert(pages.onList.includes('ברשימה') && pages.onHist.includes('בהיסטוריה') && !pages.onHist.includes('ברשימה'), 'פרסומת לפי דף: ' + JSON.stringify(pages));
  assert(pages.onPrices && pages.ids === 'bl,bh', 'פרסומת "רק למנהלים" הוצגה למשתמש, או דף בלי פרסומת לא ריק: ' + JSON.stringify(pages));
  // 🛡️ חוסמי פרסומות מסתירים אלמנטים לפי שמות כמו adBanner / .adbanner / .ad — לכן אין באתר שמות כאלה
  const blockerNames = await page.evaluate(() => [...document.querySelectorAll('[id],[class]')].filter((el) => !el.closest('#bo'))
    .flatMap((el) => [el.id, ...el.classList]).filter((n) => n && /^(ad|ads|advert\w*|ad[A-Z_-]\w*|ad(banner|side|pop|card|box|slot|unit|hero|vid|x|tag|txt|pic|cta|em|snd|vfb)\w*)$/.test(n) && !/^(add|admin|address)/.test(n)));
  assert(!blockerNames.length, 'שמות שחוסמי פרסומות מסתירים: ' + [...new Set(blockerNames)].join(', '));
  // פופאפ לדף ההיסטוריה מופיע כשנכנסים להיסטוריה, גם אם כבר הוצג פופאפ ברשימה
  const popH = await page.evaluate(async () => {
    const P = (id, title, pg) => ({ id, title, placement: 'popup', page: pg, close_after: 0, active: true, image: '', link_url: '', advertiser: '', body: '', views: 0, clicks: 0 });
    sb = __stub({ ads: [P('pl', 'פופ ברשימה', 'list'), P('ph', 'פופ בהיסטוריה', 'hist')] }); adLoadSeen.clear(); setTab('list'); hideAds(); await loadAds(true);
    maybePopupAd(); const first = document.querySelector('#ybPopBody').textContent; closeAdPop();
    setTab('hist'); await new Promise((r) => setTimeout(r, 1200)); const second = document.querySelector('#ybPop').hidden ? '' : document.querySelector('#ybPopBody').textContent; closeAdPop(); setTab('list'); return { first, second }; });
  assert(popH.first.includes('פופ ברשימה') && popH.second.includes('פופ בהיסטוריה'), 'פופאפ לפי דף: ' + JSON.stringify(popH));
  // 🔎 סרטון שלא מתנגן: מסבירים למה לפי מה שהשרת מחזיר
  const diag = await page.evaluate(async () => { const f0 = window.fetch; const r = {};
    window.fetch = async () => new Response('', { status: 200, headers: { 'content-type': 'video/mp4' } }); r.ok = await adVidDiag('https://x.supabase.co/v.mp4', 4);
    window.fetch = async () => new Response('{}', { status: 400, headers: { 'content-type': 'application/json' } }); r.missing = await adVidDiag('https://x.supabase.co/v.mp4', 4);
    window.fetch = async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }); r.page = await adVidDiag('https://x.supabase.co/v.mp4', 4);
    window.fetch = async () => { throw new TypeError('Failed to fetch'); }; r.blocked = await adVidDiag('https://x.supabase.co/v.mp4', 2);
    window.fetch = async () => new Response('', { status: 200, headers: { 'content-type': 'video/mp4' } }); r.old = await adVidDiag('https://x.supabase.co/storage/v1/object/public/ad-videos/v.mp4', 4);
    window.fetch = f0; return r; });
  assert(/סינון/.test(diag.ok) && /SQL/.test(diag.missing) && /דף חסימה/.test(diag.page) && /חוסם/.test(diag.blocked) && /חוסם פרסומות/.test(diag.old) && /להעלות שוב/.test(diag.old), 'אבחון סרטון: ' + JSON.stringify(diag));
  // לחיצה על פרסומת מובילה לפעולה באתר (למשל סורק ברקוד / יאמי) — בלי לפתוח לשונית חדשה; גם התמונה עצמה לחיצה
  const act = await page.evaluate(async () => {
    const goOpts = document.querySelectorAll('#adGo option').length;
    let called = ''; const orig = openBot; openBot = () => { called = 'yami'; };
    document.querySelector('#bo').classList.add('hidden');
    sb = __stub({ ads: [{ id: 'r1', title: 'יאמי', placement: 'side', emoji: '🤖', theme: 'green', image: '', link_url: 'https://www.yamshopping.com/?a=yami', active: true, close_after: 0, advertiser: '', body: '' }] });
    authUser = { id: 'u', email: 'u@x.com', email_confirmed_at: 'x' }; myRole = null; hideAds(); await loadAds(true);
    const cta = document.querySelector('#ybSide .ybcta'), pic = document.querySelector('#ybSide a.ybpic');
    const r = { goOpts, text: cta && cta.textContent, target: cta && cta.getAttribute('target'), pic: !!pic };
    pic.click(); r.called = called; openBot = orig; return r; });
  assert(act.goOpts >= 10, 'אין בחירה לאן הלחיצה מובילה: ' + act.goOpts);
  assert(act.text === '🤖 לשאול את יאמי' && !act.target && act.pic && act.called === 'yami', 'פעולה באתר מפרסומת לא עובדת: ' + JSON.stringify(act));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💬 יאמי כמו הצ\'אט עם האתר: סרגל להודעה — אימוג\'י, תגובה להודעה (ציטוט שמגיע גם לבינה המלאכותית) והעתקה', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { state.bot = []; openBot(); botSay('לשבת כדאי חלות ויין. להוסיף?'); });
  const row = page.locator('#botMsgs .r43.them', { hasText: 'לשבת כדאי' });
  await row.locator('.bub').hover();
  const tools = await row.locator('.tool43 button').evaluateAll((bs) => bs.map((b) => b.dataset.c43));
  assert(tools.includes('pick') && tools.includes('reply') && tools.includes('copy'), 'אין סרגל: ' + tools.join(','));
  await row.locator('[data-c43="pick"][data-em="👍"]').click();
  await row.locator('.bub').hover(); await row.locator('[data-c43="reply"]').click();
  const bar = await page.evaluate(() => document.querySelector('#botBar96').textContent);
  assert(bar.includes('יאמי') && bar.includes('לשבת כדאי'), 'אין פס "תגובה ל": ' + bar);
  const r = await page.evaluate(async () => {
    let sent = null; sb = window.__stub({}); authUser = { id: 'tester', email: 't@example.com' }; aiOff = false;
    sb.functions.invoke = (n, o) => { sent = o.body.messages; return Promise.resolve({ data: { reply: 'בסדר' }, error: null }); };
    sendToBot('רק חלות'); await new Promise((ok) => setTimeout(ok, 700));
    const me = state.bot.find((m) => m.who === 'me'), y = state.bot.find((m) => m.txt.includes('לשבת כדאי'));
    return { re: y.re, rt: me && me.rt === y.ts, q: (document.querySelector('#botMsgs .r43.me .q43') || {}).textContent || '', bar: document.querySelector('#botBar96').textContent, sent: JSON.stringify(sent) };
  });
  assert(r.re === '👍' && r.rt && r.q.includes('לשבת כדאי') && !r.bar, 'תגובה / אימוג\'י: ' + JSON.stringify(r));
  assert(r.sent.includes('בתגובה להודעה') && r.sent.includes('רק חלות'), 'הציטוט לא הגיע לבינה המלאכותית: ' + r.sent);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});
await test('קישורים ביאמי: כתובת ארוכה הופכת לקישור עם שם בעברית ("עיתים לבינה"), ובלי הזרקת קוד', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(() => {
    botSay('לוח מלא:\nhttps://itimlabina.co.il/calendar/weekly?address=' + encodeURIComponent('בני ברק, ישראל') + '&lat=32.083&lng=34.833.');
    botSay('בדיקה https://evil.example/"><img src=x onerror=alert(1)>');
    const bubs = [...document.querySelectorAll('#botMsgs .row.bot .bub')]; const a = bubs[bubs.length - 2].querySelector('a'), b = bubs[bubs.length - 1];
    return { text: a && a.textContent, href: a && a.getAttribute('href'), raw: bubs[bubs.length - 2].textContent, img: !!b.querySelector('img'), bhref: (b.querySelector('a') || {}).href || '' };
  });
  assert(r.text && r.text.includes('עיתים לבינה'), 'אין קישור עם שם: ' + r.raw);
  assert(r.href.startsWith('https://itimlabina.co.il/calendar/weekly?address=') && r.href.endsWith('lng=34.833'), 'הקישור שגוי: ' + r.href);
  assert(!r.raw.includes('itimlabina.co.il'), 'הכתובת באנגלית עדיין מוצגת');
  assert(!r.img && !r.bhref.includes('<'), 'הזרקת קוד דרך קישור');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('דפי נחיתה לגוגל: קיימים ומופיעים במפת האתר', async () => {
  const { ctx, page } = await newPage();
  const r = await page.evaluate(async () => {
    /* הקישורים מתחתית מסך הכניסה הוסרו (#171) — הדפים נבדקים לפי מפת האתר */
    const sitemap = await (await fetch('sitemap.xml')).text();
    const links = [...new Set((sitemap.match(/https:\/\/www\.yamshopping\.com\/[a-z0-9-]+\.html/g) || []).map((u) => u.slice('https://www.yamshopping.com'.length)).filter((h) => /^\/(reshimat-kniyot|hashvaat)/.test(h)))];
    const out = [];
    for (const h of links) {
      const res = await fetch(h.replace(/^\//, '')); const t = res.ok ? await res.text() : '';
      out.push({ h, ok: res.ok, h1: /<h1>[^<]+<\/h1>/.test(t), canon: t.includes('<link rel="canonical" href="https://www.yamshopping.com' + h + '">'), inMap: sitemap.includes('https://www.yamshopping.com' + h + '<') });
    }
    return { links, out };
  });
  assert(r.links.length >= 5, 'חסרים קישורים לדפי הנחיתה: ' + r.links.length);
  for (const x of r.out) { assert(x.ok && x.h1, 'דף חסר או בלי כותרת: ' + x.h); assert(x.canon, 'כתובת קנונית שגויה: ' + x.h); assert(x.inMap, 'לא במפת האתר: ' + x.h); }
  await ctx.close();
});

await test('קבלה: קבלה ארוכה נחתכת לחלקים חדים; טבלת אישור מצרפת הנחה, מסמנת שדות לא בטוחים ובודקת מול הסה״כ', async () => {
  const { ctx, page, errors } = await newPage();
  // קבלה ארוכה וצרה (900×6000): לא מוקטנת לרוחב של כמה מאות פיקסלים, אלא נחתכת לחלקים חופפים
  const prep = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 6000; const x = c.getContext('2d');
    x.fillStyle = '#eee'; x.fillRect(0, 0, 900, 6000); x.fillStyle = '#333'; for (let y = 40; y < 6000; y += 40) x.fillText('חלב 3% 1 ליטר      5.90', 50, y);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const parts = await rcPrep(new File([blob], 'r.png', { type: 'image/png' }), true);
    const sizes = await Promise.all(parts.map((d) => new Promise((r) => { const im = new Image(); im.onload = () => r([im.width, im.height]); im.src = d; })));
    return { n: parts.length, sizes, jpeg: parts.every((d) => d.startsWith('data:image/jpeg')), maxLen: Math.max(...parts.map((d) => d.length)) };
  });
  assert(prep.n >= 3 && prep.n <= 4, 'חלקים: ' + prep.n);
  assert(prep.sizes.every(([w]) => w === 900), 'רוחב: ' + JSON.stringify(prep.sizes));
  assert(prep.jpeg && prep.maxLen < 1900000, 'גודל: ' + prep.maxLen);
  const MOCK = {
    store: 'שופרסל דיל', branch: 'בני ברק', date: '2026-10-08', total: 40.5, deposit_total: 0.3,
    items: [
      { name: 'חלב 3%', brand: 'תנובה', qty: 2, list_price: 5.9, price: 5.9, total: 11.8, barcode: '7290004131074', raw: 'חלב 3% 1ל תנובה' },
      { name: 'הנחת מבצע', qty: 1, price: -2, total: -2 },
      { name: 'לחם אחיד', qty: 1, price: 7.2, total: 8.5, barcode: '72900', unsure: ['price'] },
      { name: 'עגבניות', qty: 1.235, unit: 'ק״ג', list_price: 9.9, price: 9.9, total: 12.23 },
    ],
    check: { sum: 30.83, total: 40.5, diff: 9.67, ok: false, verified: false, passes: 2, bad_lines: [2] },
  };
  const r = await page.evaluate(async (M) => {
    const calls = [];
    sb = window.__stub({}); authUser = { id: 'tester', email: 't@example.com' };
    sb.functions.invoke = (n, o) => { calls.push(o.body); return Promise.resolve({ data: { receipt: JSON.parse(JSON.stringify(M)) }, error: null }); };
    openUpload('receipt'); upImgs = ['data:image/jpeg;base64,AAAA'];
    await readUpload();
    const st = document.querySelector('#rcStatus');
    const rows = [...document.querySelectorAll('#upOut .rctbl tr[data-ur]')];
    const milk = rows[0];
    const res = {
      vision: calls[0] && calls[0].vision, tips: !!document.querySelector('.rctips'), enh: !!document.querySelector('#rcEnh'),
      rows: rows.length, milkTotal: milk.querySelector('[data-f=total]').value, deal: !!milk.querySelector('.urdeal'),
      state: st.dataset.state, text: st.textContent,
      unsure: [...document.querySelectorAll('#upOut .rcunsure')].map((e) => e.closest('tr').querySelector('[data-f=name]').value + ':' + e.dataset.f),
    };
    // מתקנים את הלחם (8.50 → 7.20) ומוסיפים את השורה שהייתה חסרה — הסכום מסתדר
    const bread = rows[1]; const bt = bread.querySelector('[data-f=total]'); bt.value = '7.20'; bt.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#rcAdd').click();
    const nr = document.querySelector('#upOut .rctbl tr[data-ur]:last-child');
    nr.querySelector('[data-f=name]').value = 'גבינה צהובה'; const nt = nr.querySelector('[data-f=total]'); nt.value = '10.97'; nt.dispatchEvent(new Event('input', { bubbles: true }));
    res.after = st.dataset.state; res.afterText = st.textContent; res.breadUnsure = bread.querySelectorAll('[data-f=price].rcunsure,[data-f=total].rcunsure').length;
    // שמירה (בלי פרסום): המחירים והכמויות נכנסים להיסטוריה
    document.querySelector('#urPub').checked = false; document.querySelector('#urStock').checked = false;
    await confirmUpload();
    const h = state.history[0]; res.hist = h && h.receipt ? h.items.map((i) => i.n + '×' + i.q + '@' + i.price).join(',') : '';
    // קבלה שהסכום שלה תואם — ✓ ירוק
    openUpload('receipt'); upImgs = ['data:image/jpeg;base64,AAAA'];
    const ok = JSON.parse(JSON.stringify(M)); ok.total = 29.53; ok.items[2].total = 7.2; ok.items[2].unsure = []; ok.items[2].barcode = ''; ok.check = { ok: true, passes: 1 };
    sb.functions.invoke = () => Promise.resolve({ data: { receipt: ok }, error: null });
    await readUpload();
    res.okState = document.querySelector('#rcStatus').dataset.state; res.okText = document.querySelector('#rcStatus').textContent;
    return res;
  }, MOCK);
  assert(r.vision === 'receipt' && r.tips && r.enh, 'מסך העלאה: ' + JSON.stringify(r));
  assert(r.rows === 3, 'שורת ההנחה צריכה להצטרף לחלב: ' + r.rows);
  assert(r.milkTotal === '9.8' && r.deal, 'חלב אחרי הנחה: ' + r.milkTotal);
  assert(r.state === 'warn' && /הפרש/.test(r.text), 'אזהרת הפרש: ' + r.state + ' ' + r.text);
  assert(r.unsure.includes('לחם אחיד:price') && r.unsure.includes('לחם אחיד:total') && r.unsure.includes('לחם אחיד:barcode'), 'סימון שדות לא בטוחים: ' + r.unsure.join(','));
  assert(!r.unsure.some((u) => u.startsWith('חלב')), 'חלב סומן בטעות: ' + r.unsure.join(','));
  assert(r.after === 'ok' && r.breadUnsure === 0, 'אחרי תיקון: ' + r.after + ' ' + r.afterText);
  assert(/לחם אחיד×1@7\.2/.test(r.hist) && /גבינה צהובה×1@10\.97/.test(r.hist) && /חלב 3%×2@4\.9/.test(r.hist), 'היסטוריה: ' + r.hist);
  assert(r.okState === 'ok' && /✓/.test(r.okText), 'סה״כ תואם: ' + r.okState + ' ' + r.okText);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

// אפליקציית האנדרואיד (android-app): הסקריפט שהיא מזריקה להורדות, והאתר מזהה שהוא בתוך האפליקציה
const APP_JAVA = fs.readFileSync(path.join(ROOT, '../android-app/src/com/yamshopping/app/AppActivity.java'), 'utf8');
const APP_DOWNLOAD_JS = APP_JAVA.match(/DOWNLOAD_JS = ([\s\S]*?);\n/)[1].match(/"((?:[^"\\]|\\.)*)"/g).map((q) => JSON.parse(q)).join('');
const APP_UA = APP_JAVA.match(/UA_MARK = "([^"]*)"/)[1];
await test('📲 אפליקציית אנדרואיד: הורדת גיבוי נשמרת דרך האפליקציה, וכפתור כניסה עם גוגל מופיע (מגרסה 2.0)', async () => {
  const { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 15; wv) Chrome/140.0 Mobile Safari/537.36' + APP_UA });
  await page.evaluate((js) => { window.YamApp = { saveFile: (n, m, b) => { window._saved = { n, m, b }; } }; eval(js); eval(js); }, APP_DOWNLOAD_JS);
  await page.evaluate(() => document.querySelector('#shBackup').click());
  let saved = null; for (let i = 0; i < 20 && !saved; i++) { await page.waitForTimeout(100); saved = await page.evaluate(() => window._saved); }
  assert(saved && /^yamh-backup-.*\.json$/.test(saved.n) && saved.m === 'application/json', 'ההורדה לא הגיעה לאפליקציה: ' + JSON.stringify(saved && { n: saved.n, m: saved.m }));
  const json = JSON.parse(Buffer.from(saved.b, 'base64').toString('utf8'));
  assert(json.user && json.user.name === 'בודק', 'תוכן הגיבוי שגוי');
  assert(await page.evaluate(() => !document.querySelector('#btnGoogle').hidden && appGoogleOK()), 'כפתור גוגל מוסתר באפליקציה 2.0');
  await page.evaluate(() => document.querySelector('#btnGoogle').click());
  const msg = await page.evaluate(() => document.querySelector('#loginErr').textContent);
  assert(msg.length > 0, 'אין הודעה אחרי לחיצה על גוגל בלי חיבור לשרת');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

// דצמבר 2026: "שיתוף סיכום החודש" שלח ישר לוואטסאפ. עכשיו באפליקציה נפתח חלון השיתוף של הטלפון (YamApp.shareText), ובמחשב — בועת בחירה (וואטסאפ, ג׳ימייל, מייל, SMS, העתקה)
await test('📤 שיתוף סיכום החודש: באפליקציה חלון השיתוף של הטלפון, במחשב בחירה בין וואטסאפ/מייל/העתקה', async () => {
  const fill = () => { const now = Date.now(); state.budget = { exp: [{ id: 'a', ts: now, amt: 120, cat: 'super', note: 'קנייה', mt: now }], paid: {}, fixed: [], cats: {} }; openBudget(); };
  let { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 12; wv) Chrome/91.0 Mobile Safari/537.36' + APP_UA });
  await page.evaluate(() => { window.YamApp = { shareText: (t) => { window._sh = t; } }; window.open = () => { window._wa = 1; return null; }; });
  await page.evaluate(fill);
  await page.evaluate(() => document.querySelector('#meBody [data-bd="share"]').click());
  const r = await page.evaluate(() => ({ sh: window._sh || '', wa: window._wa }));
  assert(/120/.test(r.sh) && !r.wa, 'באפליקציה לא נפתח חלון השיתוף של הטלפון: ' + JSON.stringify(r));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
  ({ ctx, page, errors } = await newPage());
  await page.evaluate(fill);
  await page.evaluate(() => document.querySelector('#meBody [data-bd="share"]').click());
  const nets = await page.evaluate(() => [...document.querySelectorAll('#shpop18 [data-net]')].map((b) => b.dataset.net).join(','));
  assert(/wa/.test(nets) && /em/.test(nets) && /gm/.test(nets) && /copy/.test(nets), 'במחשב אין בחירה בין דרכי שיתוף: ' + nets);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

// דצמבר 2026: ייצוא שנה לאקסל סגר את חלון האתר בטלפון חלש באפליקציה. עכשיו באפליקציה הקובץ עובר ישר ל-YamApp.saveFile (בלי blob/FileReader), ובדפדפן — הורדה רגילה
await test('📥 ייצוא שנה לאקסל: באפליקציה נשמר ישר דרך האפליקציה (עברית תקינה), בדפדפן — הורדה רגילה', async () => {
  const fill = () => { window.pro2.isPro = () => true; const now = Date.now(); state.budget = { exp: [], paid: {}, fixed: [], cats: {} };
    for (let i = 0; i < 200; i++) state.budget.exp.push({ id: 'x' + i, ts: now - i * 864e5, amt: 10 + i, cat: 'super', note: 'קנייה ' + i, mt: now });
    openBudget(); };
  let { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 12; wv) Chrome/91.0 Mobile Safari/537.36' + APP_UA });
  await page.evaluate((js) => { window.YamApp = { saveFile: (n, m, b) => { window._saved = { n, m, b }; } }; eval(js); }, APP_DOWNLOAD_JS);
  await page.evaluate(fill);
  await page.evaluate(() => document.querySelector('#meBody [data-bd="xls"]').click());
  let saved = null; for (let i = 0; i < 20 && !saved; i++) { await page.waitForTimeout(100); saved = await page.evaluate(() => window._saved); }
  assert(saved && /^yam-budget-\d{4}-\d{2}\.csv$/.test(saved.n) && saved.m === 'text/csv', 'הקובץ לא הגיע לאפליקציה: ' + JSON.stringify(saved && { n: saved.n, m: saved.m }));
  const csv = Buffer.from(saved.b, 'base64').toString('utf8');
  assert(csv.charCodeAt(0) === 0xfeff && csv.includes('"קנייה 0"') && csv.split('\r\n').length > 150, 'תוכן הקובץ שגוי: ' + csv.slice(0, 80));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
  ({ ctx, page, errors } = await newPage());
  await page.evaluate(fill);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.evaluate(() => document.querySelector('#meBody [data-bd="xls"]').click())]);
  assert(/^yam-budget-.*\.csv$/.test(dl.suggestedFilename()), 'שם קובץ בדפדפן: ' + dl.suggestedFilename());
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📲 התקנת האפליקציה: הכפתור תמיד בראש התפריט, לחיצה מתקינה ישר כשאפשר; בתוך אפליקציית האנדרואיד הוא מוסתר', async () => {
  const { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36' });
  const vis = await page.evaluate(() => { const b = document.querySelector('#miInstall'); return !!b && !b.hidden && b.parentElement.id === 'hMenu'; });
  assert(vis, 'כפתור ההתקנה לא מופיע בראש התפריט');
  // הדפדפן מאפשר התקנה: לחיצה אחת פותחת את חלון ההתקנה של הדפדפן, בלי מסך הוראות
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window._prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
  await page.evaluate(() => document.querySelector('#miInstall').click());
  await page.waitForTimeout(200);
  const r1 = await page.evaluate(() => ({ prompted: !!window._prompted, sheet: document.querySelector('#v8Sheet').classList.contains('open') }));
  assert(r1.prompted && !r1.sheet, 'התקנה ישירה: ' + JSON.stringify(r1));
  // הדפדפן לא מאפשר: הוראה קצרה לאנדרואיד בלבד
  await page.evaluate(() => document.querySelector('#miInstall').click());
  await page.waitForTimeout(200);
  const sh = await page.evaluate(() => ({ open: document.querySelector('#v8Sheet').classList.contains('open'), txt: document.querySelector('#v8SheetBody').textContent }));
  assert(sh.open && /כרום/.test(sh.txt) && !/ספארי/.test(sh.txt), 'הוראה קצרה: ' + sh.txt.slice(0, 80));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
  const app = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 15; wv) Chrome/140.0 Mobile Safari/537.36' + APP_UA });
  assert(await app.page.evaluate(() => document.querySelector('#miInstall').hidden), 'בתוך האפליקציה לא צריך כפתור התקנה');
  await app.ctx.close();
});

await test('🆕 אחרי עדכון גרסה: הודעה קטנה בתחתית, "תראו לי" מאיר כל שינוי במקומו באתר, ורק באתר — לא באפליקציה', async () => {
  const init = () => { localStorage.setItem('yam_ver_seen', '46'); };
  for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const { ctx, page, errors } = await newPage({ init, viewport: vp });
    await page.waitForTimeout(7500);
    const t = await page.evaluate(() => { const x = document.querySelector('.ts91'); return x && { txt: x.textContent, pop: !document.querySelector('#updPop').hidden }; });
    assert(t && /שיפורים חדשים באתר/.test(t.txt) && !t.pop, 'אין הודעה קטנה בתחתית: ' + JSON.stringify(t));
    await page.click('[data-ts91go]');
    const st = () => page.evaluate(() => { const tp = document.querySelector('.tp91'), sp = document.querySelector('.sp91'); if (!tp) return null;
      const r = tp.getBoundingClientRect(); return { h: tp.querySelector('b').textContent, go: tp.querySelector('[data-tp91go]').textContent, lit: !sp.classList.contains('none'),
        inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, txt: tp.textContent }; });
    let r = await st(), lit = 0; const seen = new Set();
    for (let i = 0; i < 10 && r; i++) {
      assert(r.h && !seen.has(r.h) && r.inView, 'צעד ' + (i + 1) + ': ' + JSON.stringify(r));
      assert(!/[\u{1F300}-\u{1FAFF}]/u.test(r.txt), 'אימוג\'י בסיור: ' + r.txt);
      seen.add(r.h); if (r.lit) lit++;
      if (r.go === 'סיום') break;
      await page.click('[data-tp91go]'); await page.waitForTimeout(100); r = await st();
    }
    assert(seen.size >= 3 && lit >= 2 && r.go === 'סיום', 'הסיור: ' + seen.size + ' צעדים, ' + lit + ' מוארים, ' + (r && r.go));
    await page.click('[data-tp91go]');
    assert(await page.evaluate(() => !document.querySelector('.tp91,.sp91') && localStorage.getItem('yam_ver_seen') === APP_VERSION), 'אחרי "סיום" הסיור לא נסגר');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
  const app = await newPage({ init, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile YamShoppingApp/2.2' });
  await app.page.waitForTimeout(7500);
  assert(await app.page.evaluate(() => !document.querySelector('.ts91') && document.querySelector('#updPop').hidden), 'הודעת העדכון של האתר קופצת גם באפליקציה');
  await app.ctx.close();
});

await test('💬 תיבת פניות: רקע מכסה שיחה ארוכה, מתג "לא להראות שקראתי"', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 820 } });
  const M = Array.from({ length: 60 }, (_, i) => ({ id: 'L' + i, user_id: 'u1', from_staff: i % 2 === 0, body: 'הודעה מספר ' + i, created_at: new Date(Date.now() - (60 - i) * 60000).toISOString(), read_by_user: true, read_by_staff: true, delivered_user: true, delivered_staff: true }));
  await page.evaluate((M) => { sb = __stub({ 'rpc:support_threads': [{ user_id: 'u1', name: 'משה', email: 'm@x.z', status: 'open', unread: 0, last_at: new Date().toISOString() }], support_messages: M });
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('support'); }, M);
  await page.waitForTimeout(900);
  await page.click('[data-th="u1"]'); await page.waitForTimeout(700);
  const r = await page.evaluate(() => { const b = document.querySelector('#supBox'); b.scrollTop = b.scrollHeight; const cs = getComputedStyle(b);
    return { long: b.scrollHeight > b.clientHeight * 2, att: cs.backgroundAttachment, img: cs.backgroundImage.includes('svg'), sw: !!document.querySelector('.rd96 #chRead[role="switch"]'), checked: document.querySelector('#chRead').checked }; });
  assert(r.long, 'השיחה לא ארוכה מספיק לבדיקה');
  assert(r.img && !/local/.test(r.att), 'הרקע לא קבוע מאחורי השיחה: ' + r.att);
  assert(r.sw && r.checked === false, 'מתג "לא להראות שקראתי" חסר או מסומן בלי סיבה');
  assert(await page.evaluate(() => !!document.querySelector('#supIg96 select[data-ig96="u1"]')), 'אין בורר "אישור תמונות" בכותרת השיחה');
  // המנהל מתוך האתר: רשימת השיחות, בחירת משתמש והודעה לכולם — בעיצוב החדש
  await page.click('#boClose'); await page.evaluate(() => openAdminChat161());
  await page.waitForTimeout(700);
  assert(await page.evaluate(() => !!document.querySelector('#adm161.al96 .it96[data-th="u1"] .av96') && !document.querySelector('.th161')), 'רשימת השיחות באתר לא בעיצוב החדש');
  await page.click('#adm161 .it96[data-th="u1"]'); await page.waitForTimeout(600);
  assert(await page.evaluate(() => !!document.querySelector('#adm161.c96 #adm161m .b43')), 'השיחה לא נפתחה מהרשימה');
  await page.click('#adm161 [data-back161]'); await page.waitForTimeout(600);
  await page.click('#adm161all'); await page.waitForTimeout(300);
  assert(await page.evaluate(() => !!document.querySelector('#adm161 .fm96 #bc161b') && !!document.querySelector('#adm161 .hd96 [data-back161]')), 'טופס "הודעה לכולם" לא בעיצוב החדש');
  // 📷 משתמש שהמנהל אישר לו תמונות רואה כפתור תמונה ושורה "עוד 2 תמונות"
  await page.evaluate(() => { closeSheet(); sb = __stub({ support_messages: [], 'support_img_grants:one': { until: null, remaining: 2 } }); authUser = { id: 'u9', email: 'u9@x.z' }; openChat(); });
  await page.waitForTimeout(700);
  assert(await page.evaluate(() => !!document.querySelector('.cu96 [data-c43="pic"]') && /עוד 2 תמונות/.test(document.querySelector('.ig96n').textContent)), 'משתמש מאושר לא רואה כפתור תמונה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💬 צ׳אט עם האתר: תגובה להודעה מסוימת, עריכה, אימוג׳י; כפתור תמונה רק אצל המנהל', async () => {
  const { ctx, page, errors } = await newPage();
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const M = [
    { id: 'c1', user_id: 'me', from_staff: false, author_name: 'בודק', body: 'שלום, שאלה', created_at: at(60), read_by_staff: true, read_by_user: true, topic: 'שאלה כללית', reply_to: null, edited_at: null, react_user: '', react_staff: '👍', image: '' },
    { id: 'c2', user_id: 'me', from_staff: true, author_name: 'צוות האתר', body: 'הנה <b>תשובה</b>', created_at: at(50), read_by_staff: true, read_by_user: true, topic: '', reply_to: 'c1', edited_at: at(40), react_user: '', react_staff: '', image: 'data:image/png;base64,iVBORw0KGgo=' },
    { id: 'c3', user_id: 'me', from_staff: true, author_name: 'צוות האתר', body: 'תמונה זדונית', created_at: at(45), read_by_staff: true, read_by_user: true, topic: '', reply_to: null, edited_at: null, react_user: '', react_staff: '', image: 'data:image/svg+xml;base64,PHN2Zz4=' },
  ];
  await page.evaluate((M) => { sb = __stub({ support_messages: M }); authUser = { id: 'me', email: 'x@y.z' }; openChat(); }, M);
  await page.waitForTimeout(500);
  const u = await page.evaluate(() => { document.querySelectorAll('.box43 .r43').forEach(r => r.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))); return { rows: document.querySelectorAll('#chatBox [data-mid]').length, quote: document.querySelector('#m43-c2 .q43') && document.querySelector('#m43-c2 .q43').textContent,
    img: document.querySelectorAll('#chatBox .img43').length, html: !!document.querySelector('#chatBox b:not(.nm43):not(.q43 b)'), edited: !!(document.querySelector('#m43-c2 .t43 i') || {}).textContent, re: document.querySelector('#m43-c1 .re43 svg[data-n="thumbs-up"]') ? '👍' : (document.querySelector('#m43-c1 .re43') || {}).textContent,
    editMine: !!document.querySelector('#m43-c1 [data-c43="edit"]'), editStaff: !!document.querySelector('#m43-c2 [data-c43="edit"]'), pic: !!document.querySelector('[data-c43="pic"]') }; });
  assert(u.rows === 3, 'הודעות: ' + u.rows);
  assert(u.quote && u.quote.includes('שלום, שאלה'), 'אין ציטוט של ההודעה שעליה ענו');
  assert(u.img === 1, 'רק תמונה תקינה (לא SVG) מוצגת: ' + u.img);
  assert(!u.html, 'HTML בהודעה לא אמור להיות מפוענח');
  assert(u.edited && u.re === '👍', 'חסר "נערכה" או האימוג׳י');
  assert(u.editMine && !u.editStaff, 'לקוח עורך רק את ההודעות שלו');
  assert(!u.pic, 'ללקוח אין כפתור תמונה');
  // נגיעה בהודעה פותחת את הסרגל שלה (אימוג׳י · תגובה · עריכה)
  await page.click('#m43-c2 .t43');
  assert(await page.evaluate(() => document.querySelector('#m43-c2').classList.contains('open') && document.querySelectorAll('#m43-c2 .tool43 [data-c43="pick"]').length === 6), 'אין סרגל אימוג׳י בהודעה');
  await page.click('#m43-c2 [data-c43="reply"]');
  assert((await page.textContent('#chatBar43')).includes('תגובה ל'), 'אין פס "תגובה ל"');
  await page.click('#m43-c1 .t43');
  await page.click('#m43-c1 [data-c43="edit"]');
  assert((await page.inputValue('#chatText')) === 'שלום, שאלה', 'העריכה לא ממלאת את ההודעה');
  await page.evaluate((M) => { authUser = { id: 'adm', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openAdminChat161('me'); }, M);
  await page.waitForTimeout(600);
  const a = await page.evaluate(() => { document.querySelectorAll('.box43 .r43').forEach(r => r.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))); return { pic: !!document.querySelector('#adm161 [data-c43="pic"]'), editStaff: !!document.querySelector('#m43-c2 [data-c43="edit"]'), editUser: !!document.querySelector('#m43-c1 [data-c43="edit"]') }; });
  assert(a.pic, 'למנהל יש כפתור תמונה');
  assert(a.editStaff && !a.editUser, 'המנהל עורך רק את הודעות הצוות');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💬 צ׳אט עם האתר: לחיצה על תיבת הכתיבה לפני שההודעות הגיעו מהשרת — המקלדת לא נסגרת', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 390, height: 844 } });
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const M = [{ id: 'k1', user_id: 'me', from_staff: false, author_name: 'בודק', body: 'שלום', created_at: at(30), read_by_staff: true, read_by_user: true, topic: 'שאלה כללית', reply_to: null, edited_at: null, react_user: '', react_staff: '', image: '' }];
  const M2 = M.concat([{ id: 'k2', user_id: 'me', from_staff: true, author_name: 'צוות האתר', body: 'תשובה חדשה', created_at: at(5), read_by_staff: true, read_by_user: true, topic: '', reply_to: null, edited_at: null, react_user: '', react_staff: '', image: '' }]);
  // ההודעות כבר שמורות (מוצגות מיד), והשרת עונה אחרי חצי שנייה — אז הצ'אט מצויר שוב
  await page.evaluate(([M, M2]) => { sb = __stub({ support_messages: M2 }); authUser = { id: 'me', email: 'x@y.z' }; chatMsgs = M;
    const L = loadChat; loadChat = async function () { await new Promise((r) => setTimeout(r, 500)); return L.apply(this, arguments); };
    window.__blur = 0; document.addEventListener('focusout', (e) => { if (e.target.id === 'chatText') window.__blur++; }, true); openChat(); }, [M, M2]);
  await page.waitForTimeout(150);
  await page.click('#chatText');
  await page.keyboard.type('אבג');
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => ({ active: document.activeElement && document.activeElement.id, blur: window.__blur, val: document.querySelector('#chatText').value, n: document.querySelectorAll('#chatText').length, fresh: !!document.getElementById('m43-k2') }));
  assert(r.fresh, 'ההודעה החדשה מהשרת לא הוצגה');
  assert(r.n === 1, 'יותר מתיבת כתיבה אחת: ' + r.n);
  assert(r.active === 'chatText' && !r.blur, 'תיבת הכתיבה איבדה את הפוקוס (המקלדת נסגרת): ' + JSON.stringify(r));
  assert(r.val === 'אבג', 'הטקסט שהוקלד נעלם: ' + r.val);
  // ממשיכים לעבוד רגיל: תגובה להודעה + שליחה
  await page.click('#m43-k2 .t43'); await page.click('#m43-k2 [data-c43="reply"]');
  assert((await page.textContent('#chatBar43')).includes('תגובה ל'), 'אין פס "תגובה ל" אחרי הציור מחדש');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💬 צ׳אט: הדבקת תמונה (Ctrl+V) וגרירת תמונה לצ׳אט — אצל המנהל, וללקוח רק כשמותר לו', async () => {
  const { ctx, page, errors } = await newPage();
  const M = [{ id: 'p1', user_id: 'me', from_staff: false, author_name: 'בודק', body: 'שלום', created_at: new Date().toISOString(), read_by_staff: true, read_by_user: true, topic: '', reply_to: null, edited_at: null, react_user: '', react_staff: '', image: '' }];
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await page.evaluate((M) => { sb = __stub({ support_messages: M }); authUser = { id: 'me', email: 'x@y.z' }; openChat(); }, M);
  await page.waitForTimeout(500);
  const mk = (b64) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], 'a.png', { type: 'image/png' })); return dt; };
  const fire = async (sel, kind) => page.evaluate(([sel, kind, b64, mkS]) => { const mk = eval(mkS); const dt = mk(b64); const el = document.querySelector(sel);
    if (kind === 'paste') { const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; }
    el.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })); const over = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }); el.dispatchEvent(over);
    const hl = el.classList.contains('drop96'); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return { hl, off: !el.classList.contains('drop96') }; }, [sel, kind, PNG, mk.toString()]);
  // לקוח בלי אישור לתמונות: ההדבקה לא נתפסת ואין תמונה
  assert(!(await fire('#chatText', 'paste')), 'ללקוח בלי אישור ההדבקה לא אמורה להיתפס');
  await page.waitForTimeout(300);
  assert(!(await page.$('#chatBar43 img')), 'ללקוח בלי אישור לא אמורה להתווסף תמונה');
  // מנהל: הדבקה
  await page.evaluate((M) => { authUser = { id: 'adm', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openAdminChat161('me'); }, M);
  await page.waitForTimeout(600);
  assert(await fire('#adm161txt', 'paste'), 'ההדבקה של תמונה לא נתפסה');
  await page.waitForSelector('#adm161bar img', { timeout: 3000 });
  await page.click('#adm161bar [data-c43="noimg"]');
  assert(!(await page.$('#adm161bar img')), 'הסרת התמונה לא עבדה');
  // מנהל: גרירה לתוך רשימת ההודעות
  const d = await fire('#adm161m', 'drop');
  assert(d.hl && d.off, 'אין סימון בזמן גרירה / הסימון לא ירד: ' + JSON.stringify(d));
  await page.waitForSelector('#adm161bar img', { timeout: 3000 });
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💬 צ׳אט מהיר: רק 60 הודעות אחרונות + "הודעות קודמות"; הורדה והעתקה של תמונה', async () => {
  const { ctx, page, errors } = await newPage();
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const M = Array.from({ length: 150 }, (_, i) => ({ id: 'F' + i, user_id: 'me', from_staff: i % 2 === 1, author_name: 'x', body: 'הודעה ' + i, created_at: at(300 - i), read_by_staff: true, read_by_user: true, topic: '', reply_to: i === 149 ? 'F3' : null, edited_at: null, react_user: '', react_staff: '', image: i === 148 ? PNG : '' }));
  await page.evaluate((M) => { sb = __stub({ support_messages: M }); authUser = { id: 'me', email: 'x@y.z' }; openChat(); }, M);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({ rows: document.querySelectorAll('#chatBox [data-mid]').length, more: !!document.querySelector('#chatBox [data-c43="more"]'), tools: document.querySelectorAll('#chatBox .tool43 button').length }));
  assert(r.rows === 60 && r.more, 'צריכות להיות 60 הודעות וכפתור "הודעות קודמות": ' + JSON.stringify(r));
  assert(r.tools === 0, 'הסרגלים לא אמורים להיבנות מראש: ' + r.tools);
  await page.click('#chatBox [data-c43="more"]');
  assert(await page.evaluate(() => document.querySelectorAll('#chatBox [data-mid]').length) === 150, 'אחרי "הודעות קודמות" כל ההודעות מוצגות');
  // קפיצה להודעה ישנה שלא מוצגת (F3) — מרחיבים ומגיעים אליה
  await page.evaluate((M) => { sb = __stub({ support_messages: M }); openChat(); }, M);
  await page.waitForTimeout(500);
  await page.click('#m43-F149 .q43');
  assert(await page.evaluate(() => !!document.getElementById('m43-F3')), 'הקפיצה להודעה ישנה לא הציגה אותה');
  // תמונה: בסרגל כפתור שמירה, ובתמונה מוגדלת — הורדה + העתקה
  await page.click('#m43-F148 .t43');
  assert(await page.evaluate(() => !!document.querySelector('#m43-F148 [data-c43="save"]')), 'אין כפתור שמירת תמונה בסרגל');
  const dl = page.waitForEvent('download');
  await page.click('#m43-F148 [data-c43="save"]');
  const d = await dl;
  assert(/^chat-\d{8}-\d{6}\.png$/.test(d.suggestedFilename()), 'שם קובץ: ' + d.suggestedFilename());
  await page.click('#m43-F148 .img43');
  assert(await page.evaluate(() => document.querySelectorAll('.lb43 [data-lb]').length) === 3, 'אין כפתורי הורדה / העתקה בתמונה המוגדלת');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('.lb43 [data-lb="copy"]');
  await page.waitForTimeout(400);
  assert(await page.evaluate(async () => { try { const it = await navigator.clipboard.read(); return it[0].types.includes('image/png'); } catch (e) { return 'err ' + e.message; } }) === true, 'התמונה לא הועתקה ללוח');
  await page.click('.lb43 [data-lb="x"]');
  assert(!(await page.$('.lb43')), 'סגירה לא סגרה את התמונה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💬 שיחה ארוכה מאוד (1,200 הודעות): ההודעות החדשות מופיעות, ו"הודעות קודמות" מביא מהשרת עד הראשונה', async () => {
  const { ctx, page, errors } = await newPage();
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  const M = Array.from({ length: 1200 }, (_, i) => ({ id: 'L' + i, user_id: 'u1', from_staff: i % 3 === 0, author_name: 'x', body: 'הודעה ' + i, created_at: new Date(t0 + i * 60000).toISOString(), read_by_staff: true, read_by_user: true, delivered_user: true, topic: '', reply_to: null, edited_at: null, react_user: '', react_staff: '', image: '' }));
  await page.evaluate((M) => {
    const base = __stub({ 'rpc:support_threads': [{ user_id: 'u1', name: 'משה', email: 'm@x.z', status: 'open', unread: 0, total: M.length, last_body: M[M.length - 1].body, last_at: M[M.length - 1].created_at }], 'rpc:admin_user_list': [] });
    // שרת מדומה שמכבד lt / order / limit — כמו Supabase
    const q = () => { const st = { lt: null, desc: false, lim: 1e9 }; const o = {
      select() { return o; }, eq() { return o; }, in() { return o; }, update() { return o; },
      lt(k, v) { st.lt = v; return o; }, order(k, op) { st.desc = !!(op && op.ascending === false); return o; }, limit(n) { st.lim = n; return o; },
      then(res, rej) { let a = M.filter((m) => !st.lt || m.created_at < st.lt); a = a.slice().sort((x, y) => x.created_at.localeCompare(y.created_at)); if (st.desc) a.reverse(); return Promise.resolve({ data: a.slice(0, st.lim), error: null }).then(res, rej); } }; return o; };
    sb = Object.assign({}, base, { from: (n) => n === 'support_messages' ? q() : base.from(n) });
    const b = document.createElement('div'); b.id = 'tst161'; b.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto'; document.body.appendChild(b);
    window.drawThreads161(b);
  }, M);
  await page.waitForSelector('#tst161 [data-th]');
  await page.click('#tst161 [data-th]');
  await page.waitForSelector('#adm161m [data-mid]');
  assert(await page.evaluate(() => !!document.getElementById('m43-L1199')), 'ההודעה האחרונה (1199) לא מופיעה בשיחה');
  for (let i = 0; i < 40; i++) {
    const more = await page.$('#adm161m [data-c43="more"]'); if (!more) break;
    await more.click(); await page.waitForTimeout(60);
  }
  const r = await page.evaluate(() => { const ids = [...document.querySelectorAll('#adm161m [data-mid]')].map((x) => x.dataset.mid); return { n: ids.length, uniq: new Set(ids).size, first: ids[0], last: ids[ids.length - 1], more: !!document.querySelector('#adm161m [data-c43="more"]') }; });
  assert(r.n === 1200 && r.uniq === 1200 && r.first === 'L0' && r.last === 'L1199' && !r.more, 'אחרי "הודעות קודמות" צריכות להיות כל 1,200 ההודעות, בלי כפילויות: ' + JSON.stringify(r));
  assert(!errors.length, 'שגיאות: ' + errors.join(' | '));
  await ctx.close();
});

await test('💬 צ׳אט ארוך בטלפון: ההודעות נגללות בתוך החלון (בלי :has, כמו ב-WebView ישן), שליחה בלי שגיאה', async () => {
  const { ctx, page, errors } = await newPage();
  const at = (m) => new Date(Date.now() - m * 60000).toISOString();
  const M = Array.from({ length: 40 }, (_, i) => ({ id: 'L' + i, user_id: 'me', from_staff: i % 2 === 1, author_name: i % 2 ? 'צוות האתר' : 'בודק', body: 'הודעה מספר ' + i + ' — טקסט קצת ארוך כדי למלא שורה', created_at: at(200 - i), read_by_staff: true, read_by_user: true, topic: i ? '' : 'שאלה כללית', reply_to: null, edited_at: null, react_user: '', react_staff: '', image: '' }));
  await page.evaluate((M) => { sb = __stub({ support_messages: M }); authUser = { id: 'me', email: 'x@y.z' }; openChat(); }, M);
  await page.waitForTimeout(600);
  const s = await page.evaluate(() => { const b = document.querySelector('#chatBox'), body = document.querySelector('#v8SheetBody');
    return { cls: document.querySelector('#v8Sheet').classList.contains('cu96s'), sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop, bodyScroll: body.scrollHeight - body.clientHeight, head: getComputedStyle(document.querySelector('#v8Sheet .phead')).display }; });
  assert(s.cls, 'חלון הצ׳אט בלי המחלקה cu96s');
  assert(s.sh > s.ch + 200, 'ההודעות לא בתוך תיבה נגללת: ' + s.sh + '/' + s.ch);
  assert(s.sh - s.st - s.ch < 40, 'הצ׳אט לא נפתח בהודעה האחרונה');
  assert(s.bodyScroll <= 1, 'כל החלון נגלל במקום ההודעות: ' + s.bodyScroll);
  assert(s.head === 'none', 'כותרת כפולה');
  if (process.env.SHOT) { await page.mouse.wheel(0, -600); await page.waitForTimeout(200); await page.screenshot({ path: process.env.SHOT + '/chat-scrolled.png' }); }
  await page.fill('#chatText', 'בדיקה');
  await page.click('#chatSend');
  await page.waitForTimeout(400);
  await page.evaluate(() => openSheet('x', '<p>x</p>'));
  assert(!(await page.evaluate(() => document.querySelector('#v8Sheet').classList.contains('cu96s'))), 'חלון אחר נשאר בעיצוב הצ׳אט');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📋 תוכנית להיום: יאמי שומר רק כשמבקשים ליום מסוים, ואפשר למחוק את הבאנר ב-✕', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => { const d = new Date().getDay(); delete state.plans[d];
    await botReply('יום ' + DAYS[d] + ' צריך להתקשר לאמא'); const junk = (state.plans[d] || []).length;
    state.plans[d] = ['חלב', 'לחם']; save(); render(); const open = document.querySelector('#banner').classList.contains('open');
    document.querySelector('#banner [data-plandel]').click();
    return { junk, open, after: document.querySelector('#banner').classList.contains('open'), left: (state.plans[d] || []).length }; });
  assert(!r.junk, 'משפט שמוזכר בו יום נשמר כתוכנית');
  assert(r.open && !r.after && !r.left, 'הבאנר לא נמחק ב-✕');
  // אחרי ✕ התוכנית לא חוזרת כשמכשיר אחר (או הענן) עוד מחזיק אותה — גם בלי planMeta (גרסה ישנה), ובשליחה לענן
  const back = await page.evaluate(() => { const d = new Date().getDay(); applyRemote({ plans: { [d]: ['קשקוש'] } }, false); const a = (state.plans[d] || []).length;
    const p = syncPayload(); return { a, sent: (p.plans[d] || []).length, meta: !!(p.planMeta[d] && p.planMeta[d].x) }; });
  assert(!back.a && !back.sent && back.meta, 'התוכנית שנמחקה חזרה מהסנכרון: ' + JSON.stringify(back));
  // תוכנית חדשה שנשמרה אחרי המחיקה כן מגיעה; ב-⚙️ רואים ומוחקים; כיבוי — אין באנר ויאמי לא שומרת
  const st = await page.evaluate(async () => { const d = new Date().getDay(); applyRemote({ plans: { [d]: ['ביצים'] }, planMeta: { [d]: { s: Date.now() + 1000 } } }, false); render();
    const got = document.querySelector('#banner').classList.contains('open');
    openView66(); const row = !!document.querySelector('.v66 [data-pdel66="' + d + '"]');
    document.querySelector('.v66 [data-pdel66="' + d + '"]').click(); const gone = !(state.plans[d] || []).length && !document.querySelector('.v66 [data-pdel66]');
    const cb = document.querySelector('.v66 [data-v66="plans"]'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
    await botReply('תוכנית ליום ' + DAYS[d] + ': תוסיף חלב'); render();
    return { got, row, gone, off: state.noPlans === true, saved: (state.plans[d] || []).length, banner: document.querySelector('#banner').classList.contains('open') }; });
  assert(st.got && st.row && st.gone && st.off && !st.saved && !st.banner, 'תוכניות בהגדרות / כיבוי: ' + JSON.stringify(st));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🤝 קהילה: לוח הצעות עם "גם אני רוצה" וסטטוסים, טיפים באישור, מבצעים שמצאתי, שגרירים ותגים, ו"מחיר שגוי" עם טיפול המנהל', async () => {
  const { ctx, page, errors } = await newPage();
  const B = [{ e: '🎖️', l: 'שגריר' }];
  const D = {
    'rpc:suggestions_list': [
      { id: 's1', title: 'הדפסת הרשימה לפי מחלקות', body: 'שיהיה קל בסופר', status: 'working', reply: 'עובדים על זה 🙂', pinned: true, hidden: false, votes: 12, extra_votes: 0, my_vote: true, is_mine: false, author: 'משה', badges: B, created_at: '2026-10-20T09:00:00Z', status_at: '2026-10-21T09:00:00Z' },
      { id: 's2', title: 'מצב כהה אוטומטי בלילה', body: '', status: 'new', reply: '', pinned: false, hidden: false, votes: 3, extra_votes: 0, my_vote: false, is_mine: true, author: 'בודק', badges: [], created_at: '2026-10-22T08:00:00Z' },
      { id: 's3', title: 'תזכורת לפני חגים', body: '', status: 'done', reply: '', pinned: false, hidden: false, votes: 30, extra_votes: 0, my_vote: false, is_mine: false, author: 'רחל', badges: [{ e: '🏅', l: 'מדווח מצטיין' }], created_at: '2026-10-01T08:00:00Z' }],
    'rpc:suggestion_vote': 4,
    'rpc:tips_list': [
      { id: 't1', body: 'ביום חמישי בערב יש הנחות על לחמים ועוגות', category: 'קניות', status: 'approved', pinned: true, likes: 9, my_like: false, is_mine: false, author: 'יעקב', badges: B, created_at: '2026-10-19T09:00:00Z' },
      { id: 't2', body: 'לבדוק מחיר לק"ג ולא רק מחיר לאריזה', category: 'מבצעים', status: 'pending', pinned: false, likes: 0, my_like: false, is_mine: true, author: 'בודק', badges: [], created_at: '2026-10-22T09:00:00Z' }],
    'rpc:deals_found': [
      { id: 'd1', chain: 'רמי לוי', branch: 'בני ברק', title: 'חלב תנובה 1+1', body: 'רק בקרטון 1 ליטר', ends_at: '2026-10-30T21:59:00Z', has_image: false, author: 'שרה', badges: B, by_store: false, ok: 5, gone: 0, last_ok: '2026-10-22T07:00:00Z', my_vote: 0, is_mine: false, created_at: '2026-10-21T09:00:00Z' },
      { id: 'd2', chain: 'יש חסד', branch: '', title: 'עוף טרי 19.90 לק"ג', body: '', ends_at: null, has_image: false, author: 'מנהל הסניף', badges: [], by_store: true, ok: 0, gone: 3, my_vote: 0, is_mine: false, created_at: '2026-10-15T09:00:00Z' }],
    'rpc:deal_vote': { ok: 6, gone: 0, mine: 1 },
    'rpc:community_ambassadors': [{ rank: 1, name: 'משה', joined: 7, badges: B, is_amb: true, is_me: false }, { rank: 2, name: 'בודק', joined: 2, badges: [], is_amb: false, is_me: true }],
    'rpc:amb_min': 3, 'rpc:my_badges': [],
    'rpc:admin_badges': [{ id: 'b1', user_id: 'u1', name: 'רחל', email: 'r@x.com', kind: 'custom', emoji: '🏅', label: 'מדווח מצטיין', note: '', hidden: false, auto: false, joined: 0 },
      { id: null, user_id: 'u2', name: 'משה', email: 'm@x.com', kind: 'amb', emoji: '🎖️', label: 'שגריר', note: '', hidden: false, auto: true, joined: 7 }],
    'rpc:admin_user_list': [{ id: 'u1', name: 'רחל', email: 'r@x.com' }],
    'rpc:staff_flagged_prices': [{ id: 'p1', product: 'במבה', chain: 'רמי לוי', branch: 'בני ברק', price: 9.9, currency: 'ILS', confirms: 1, wrong: 2, by_name: 'דוד', created_at: '2026-10-20T09:00:00Z',
      reports: [{ name: 'שרה', price: 5.5, note: 'במבצע עכשיו', at: '2026-10-22T08:00:00Z' }, { name: 'יוסי', price: null, note: '', at: '2026-10-21T08:00:00Z' }] }],
    'rpc:staff_price_fix': 'ok', 'rpc:price_wrong_report': { ok: 0, wrong: 1, mine: -1 } };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; openCommunity44(); }, D);
  await page.waitForTimeout(400);
  let r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody');
    return { tabs: b.querySelectorAll('[data-t44]').length, cards: b.querySelectorAll('[data-sid44]').length, pin: !!b.querySelector('.c44.pin'), st: b.textContent.includes('בעבודה'), reply: b.textContent.includes('עובדים על זה'), badge: b.textContent.includes('שגריר'), staffSel: !!b.querySelector('[data-sst44]'), editMine: !!b.querySelector('[data-sedit44="s2"]'), editOther: !!b.querySelector('[data-sedit44="s1"]') }; });
  assert(r.tabs === 4 && r.cards === 3 && r.pin && r.st && r.reply && r.badge, 'לוח הצעות: ' + JSON.stringify(r));
  assert(!r.staffSel && r.editMine && !r.editOther, 'משתמש רגיל: רק עריכה של ההצעה שלו, בלי סטטוס: ' + JSON.stringify(r));
  await page.click('[data-svote44="s2"]'); await page.waitForTimeout(200);
  r = await page.evaluate(() => document.querySelector('[data-svote44="s2"]').textContent);
  assert(r.includes('4') && (await page.$eval('[data-svote44="s2"]', (b) => b.classList.contains('on'))), 'גם אני רוצה: ' + r);
  await page.click('[data-sf44f="done"]'); await page.waitForTimeout(100);
  assert(await page.evaluate(() => document.querySelectorAll('[data-sid44]').length === 1), 'סינון לפי סטטוס');
  await page.click('[data-t44="tips"]'); await page.waitForTimeout(300);
  r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody'); return { cards: b.querySelectorAll('[data-tid44]').length, pend: b.textContent.includes('ממתין לאישור'), ok: !!b.querySelector('[data-tok44]') }; });
  assert(r.cards === 2 && r.pend && !r.ok, 'טיפים: ' + JSON.stringify(r));
  await page.click('[data-t44="deals"]'); await page.waitForTimeout(300);
  r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody'); return { cards: b.querySelectorAll('[data-did44]').length, doubt: b.textContent.includes('כנראה נגמר'), ok: b.textContent.includes('אישרו שעדיין בתוקף') }; });
  assert(r.cards === 2 && r.doubt && r.ok, 'מבצעים: ' + JSON.stringify(r));
  await page.click('[data-dvote44="d1|1"]'); await page.waitForTimeout(200);
  assert(await page.evaluate(() => document.querySelector('[data-dvote44="d1|1"]').textContent.includes('6')), 'עדיין בתוקף לא נספר');
  await page.click('[data-t44="amb"]'); await page.waitForTimeout(300);
  r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody'); return { rows: b.querySelectorAll('.rk44').length, admin: !!b.querySelector('[data-bdsave44]') }; });
  assert(r.rows === 2 && !r.admin, 'שגרירים: ' + JSON.stringify(r));
  // ❌ "לא נכון" על מחיר → חלון "מה המחיר הנכון?"
  await page.evaluate(() => { closeSheet(); document.body.insertAdjacentHTML('beforeend', '<div class="grp" id="tg44"><h3>🏷️ במבה — הכי זול</h3><div class="price-row" data-pid="p1"><span class="pr-chain">רמי לוי</span><span class="pr-amt">₪9.90</span><button data-vote="p1|-1">❌ <b>1</b></button></div></div>'); });
  await page.click('#tg44 [data-vote="p1|-1"]'); await page.waitForTimeout(700);
  r = await page.evaluate(() => ({ open: document.querySelector('#v8Sheet').classList.contains('open'), inp: !!document.querySelector('#wp44p'), txt: document.querySelector('#v8SheetBody').textContent.includes('במבה') }));
  assert(r.open && r.inp && r.txt, 'חלון מחיר שגוי: ' + JSON.stringify(r));
  await page.fill('#wp44p', '5.5'); await page.click('#wp44go'); await page.waitForTimeout(200);
  assert(await page.evaluate(() => !document.querySelector('#v8Sheet').classList.contains('open')), 'הדיווח לא נשלח');
  await page.evaluate(() => document.querySelector('#tg44').remove());
  // מנהל: סטטוסים, עריכה, אישור טיפ, ניהול תגים, ומחירים שגויים — באתר ובבק אופיס
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openCommunity44('sugg'); }, D);
  await page.waitForTimeout(400);
  r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody'); return { tabs: b.querySelectorAll('[data-t44]').length, sel: b.querySelectorAll('[data-sst44]').length, edit: b.querySelectorAll('[data-sedit44]').length }; });
  assert(r.tabs === 5 && r.sel === 3 && r.edit === 3, 'מנהל בלוח ההצעות: ' + JSON.stringify(r));
  await page.click('[data-sedit44="s1"]'); await page.waitForTimeout(100);
  assert(await page.evaluate(() => !!document.querySelector('[data-sf44="s1"] [data-f=status]') && !!document.querySelector('[data-sf44="s1"] [data-f=reply]')), 'עריכת מנהל: אין סטטוס/תגובה');
  await page.click('[data-t44="tips"]'); await page.waitForTimeout(300);
  assert(await page.evaluate(() => !!document.querySelector('[data-tok44="t2"]')), 'אין כפתור אישור טיפ למנהל');
  await page.click('[data-t44="amb"]'); await page.waitForTimeout(400);
  r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody'); return { save: !!b.querySelector('[data-bdsave44]'), list: b.querySelectorAll('[data-bdedit44]').length, min: !!b.querySelector('#amb44min'), auto: b.textContent.includes('אוטומטי') }; });
  assert(r.save && r.list === 2 && r.min && r.auto, 'ניהול תגים: ' + JSON.stringify(r));
  await page.click('[data-t44="flags"]'); await page.waitForTimeout(300);
  r = await page.evaluate(() => { const b = document.querySelector('#v8SheetBody'); return { rep: b.querySelectorAll('.pf44 .rep').length, upd: !!b.querySelector('[data-pfp44="5.5"]') }; });
  assert(r.rep === 2 && r.upd, 'מחירים שגויים בלוח: ' + JSON.stringify(r));
  await page.click('[data-pfp44="5.5"]'); await page.waitForTimeout(200);
  assert(await page.evaluate(() => !document.querySelector('#v8SheetBody [data-pfid44]')), 'העדכון לא סגר את הדיווח');
  await page.evaluate(() => { closeSheet(); openBO('prices'); }); await page.waitForTimeout(600);
  assert(await page.evaluate(() => !!document.querySelector('#bo44flags [data-pfx44="correct"]')), 'אין מחירים שגויים בראש לשונית המחירים בבק אופיס');
  await page.evaluate(() => boShow('community')); await page.waitForTimeout(500);
  assert(await page.evaluate(() => document.querySelectorAll('#boMain [data-sid44]').length === 3), 'אין לוח קהילה בבק אופיס');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('⚙️ גלגל ההגדרות בטלפון: משתמש רגיל רואה גלגל אחד (לא שלושה), פרו — גלגל עם קו ורוד', async () => {
  const { ctx, page, errors } = await newPage();
  const vis = () => page.evaluate(() => [...document.querySelectorAll('#btnMenu svg')].filter((s) => getComputedStyle(s).display !== 'none').length);
  assert(await vis() === 1, 'משתמש רגיל רואה יותר מגלגל אחד');
  assert(await page.evaluate(() => !document.querySelector('#btnMenu .pro2halo')), 'עותקי הקו הוורוד נוצרו למשתמש רגיל');
  await page.evaluate(() => window.pro2.__test({ pro: true }));
  assert(await page.evaluate(() => { const h = document.querySelector('#btnMenu .pro2halo'); return h && getComputedStyle(h).position === 'absolute'; }), 'לפרו אין קו ורוד מסביב לגלגל');
  await page.evaluate(() => window.pro2.__test({ pro: false }));
  assert(await vis() === 1, 'אחרי שפרו נגמר נשארו שלושה גלגלים');
  assert(errors.length === 0, errors.join(' | '));
  await ctx.close();
});

await test('🎨 ערכות צבע (2.0): כחול כהה לכולם, השאר רק לפרו; "לילה" מדליק מצב כהה, והבחירה נשמרת אחרי רענון', async () => {
  const { ctx, page, errors } = await newPage();
  // בעיצוב 2.0 הערכות נבחרות ב"צבע הלוגו" בראש ההגדרות; החלון עצמו נשאר
  await page.evaluate(() => openTheme36());
  assert(await page.locator('.th36').count() === 5, 'אין 5 ערכות בחלון');
  assert(await page.locator('.th36.lock').count() === 4, 'למי שאינו פרו ארבע ערכות לא נעולות');
  await page.click('.th36[data-th="mint"]');
  assert(await page.evaluate(() => !document.body.classList.contains('th-mint')), 'ערכת פרו נפתחה למי שאינו פרו');
  await page.evaluate(() => { window.pro2.__test({ pro: true }); openTheme36(); });
  await page.click('.th36[data-th="mint"]');
  const hdr = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--hdr').trim());
  assert(hdr === '#1b7d65', 'צבע הערכה לא השתנה: ' + hdr);
  await page.click('.th36[data-th="night"]');
  assert(await page.evaluate(() => document.body.classList.contains('th-night') && document.body.classList.contains('dark') && state.dark), 'לילה לא הדליק מצב כהה');
  await page.click('.th36[data-th="sea"]');
  assert(await page.evaluate(() => !document.body.classList.contains('dark') && ![...document.body.classList].some((c) => c.startsWith('th-'))), 'החזרה לכחול כהה לא ניקתה');
  await page.click('.th36[data-th="sky"]');
  await page.reload(); await page.waitForTimeout(1500);
  assert(await page.evaluate(() => !document.body.classList.contains('th-sky')), 'ערכת פרו הוצגה בלי פרו');
  assert(await page.evaluate(() => { window.pro2.__test({ pro: true }); return document.body.classList.contains('th-sky'); }), 'הבחירה לא נשמרה אחרי רענון');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🗑️ מחיקת מוצר מהרשימה: במחשב ✕ שמופיע במעבר עכבר, בטלפון בלחיצה על המוצר ← מחיקה (עיצוב 2.0)', async () => {
  for (const viewport of [{ width: 1920, height: 1000 }, { width: 390, height: 844 }]) {
    const { ctx, page, errors } = await newPage({ viewport });
    await page.evaluate(() => ['חלב טרה', 'לחם', 'ביצים'].forEach((n) => addItem(n)));
    await page.evaluate(() => { document.querySelectorAll('#v8Sheet.open').forEach((x) => x.classList.remove('open')); });
    const id = await page.evaluate(() => state.lists.find((l) => l.id === state.active).items.find((i) => i.n === 'חלב טרה').id);
    if (viewport.width > 1000) { await page.hover('#paneList [data-edititem="' + id + '"]'); await page.click('#paneList [data-delitem="' + id + '"]'); }
    else { await page.click('#paneList [data-edititem="' + id + '"]'); await page.locator('#v8Sheet.open button', { hasText: 'מחיקה' }).click(); }
    assert(await page.evaluate(() => !state.lists.find((l) => l.id === state.active).items.some((i) => i.n === 'חלב טרה')), viewport.width + ': המוצר לא נמחק');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('🍅 שם מוצר לא נשבר באמצע מילה ("עגבניו/ת") כשליד הכמות יש מחיר ו"↩️ סופר" — הם יורדים שורה', async () => {
  for (const width of [320, 427]) {
    const { ctx, page, errors } = await newPage({ viewport: { width, height: 844 } });
    await page.evaluate(() => { addItem('חלב', ''); addItem('עגבניות', '1 ק״ג'); document.querySelectorAll('#v8Sheet.open').forEach((x) => x.classList.remove('open')); });
    /* כמו ש-094-runtotal.js מוסיף ליד המוצר: מחיר ו"להחזיר לסופר" */
    await page.evaluate(() => document.querySelectorAll('#paneList .bub .bl2').forEach((b) => { const t = document.createElement('span'); t.className = 'rt94p'; t.textContent = '≈ 5.90 ₪ · שוק העיר'; const m = document.createElement('button'); m.className = 'rt94mv back'; m.textContent = '↩️ אושר עד'; b.append(t, m); }));
    const lines = await page.evaluate(() => { const n = [...document.querySelectorAll('#paneList .nm')].find((e) => e.textContent === 'עגבניות'); const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
    assert(lines === 1, width + ': "עגבניות" נשבר ל-' + lines + ' שורות');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('↕️ גרירה לשינוי סדר המוצרים (עכבר + מקלדת), הסדר נשמר גם אחרי סנכרון; תמונה למוצר מהגלריה; הערה מוצגת', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => ['חלב טרה', 'לחם', 'ביצים', 'גבינה', 'עגבניות'].forEach((n) => addItem(n)));
  const order = () => page.evaluate(() => curList().items.map((i) => i.n).join(','));
  // כפתור הנגישות הצף (שהמשתמש יכול לגרור הצידה) לא יכסה את ידית הגרירה כשמעל הרשימה יש כרטיס גבוה (למשל בחנוכה)
  await page.evaluate(() => { const a = document.getElementById('a11yFab'); if (a) a.style.visibility = 'hidden'; });
  const h = await page.locator('[data-ixdrag]').nth(4).boundingBox(), t = await page.locator('[data-ixdrag]').nth(2).boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2, t.y + 4, { steps: 10 }); await page.mouse.up();
  assert(await order() === 'חלב טרה,לחם,עגבניות,ביצים,גבינה', 'גרירה: ' + await order());
  await page.locator('[data-ixdrag]').nth(2).focus(); await page.keyboard.press('ArrowUp');
  assert(await order() === 'חלב טרה,עגבניות,לחם,ביצים,גבינה', 'מקלדת: ' + await order());
  // סנכרון: הסדר נשמר גם כשהרשימה מתמזגת עם עותק מהענן
  const merged = await page.evaluate(() => { const l = curList(); const remote = JSON.parse(JSON.stringify(l)); remote.items.reverse(); return mergeLists(state.lists, [remote], null).find((x) => x.id === l.id).items.map((i) => i.n).join(','); });
  assert(merged === 'חלב טרה,עגבניות,לחם,ביצים,גבינה', 'אחרי סנכרון: ' + merged);
  // תמונה: מוקטנת ונשמרת במוצר, מוצגת ברשימה במקום האימוג'י
  const id = await page.evaluate(() => curList().items[0].id);
  await page.evaluate((i) => openItemEdit(i), id);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('#ixFile', { name: 'p.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(500);
  await page.fill('#ieNote', 'רק בקבוק זכוכית'); await page.click('#ieSave');
  const r = await page.evaluate((i) => ({ img: (curList().items.find((x) => x.id === i).img || '').slice(0, 23), thumb: !!document.querySelector('#paneList [data-ixphoto="' + i + '"] img'), note: document.querySelector('#paneList').textContent.includes('רק בקבוק זכוכית') }), id);
  assert(r.img === 'data:image/jpeg;base64,' && r.thumb, 'תמונה לא נשמרה/לא מוצגת');
  assert(r.note, 'ההערה לא מוצגת');
  // תמונה מזויפת מהענן לא נכנסת
  assert(await page.evaluate(() => cleanItem({ n: 'x', img: 'javascript:alert(1)' }).img === undefined), 'img לא נוקה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('ברקוד בשורת ההוספה + כל מוצר בקטגוריה הנכונה (ותיקון שנזכר)', async () => {
  const { ctx, page, errors } = await newPage();
  assert(await page.locator('#inputRow #btnScan45').isVisible(), 'אין כפתור 📷 בשורת ההוספה');
  const r = await page.evaluate(async () => {
    const o = {};
    o.alias = resolveCat('עגבניה');
    // מוצר מהמאגר עם קטגוריה שהמנהל קבע — גובר על הניחוש המובנה
    dbProducts = [{ name: 'גבינה', brand: '', category: 'שימורים', barcode: null, emoji: '' }, { name: 'שוקו', brand: 'יטבתה', category: 'שתייה', barcode: '7290000000017', emoji: '' }];
    curList().items = []; addItem('שוקו', ''); addItem('שוקו יטבתה', '');
    await loadDbProducts.call(null).catch(() => {});
    dbProducts = [{ name: 'גבינה', brand: '', category: 'שימורים', barcode: null, emoji: '' }, { name: 'שוקו', brand: 'יטבתה', category: 'שתייה', barcode: '7290000000017', emoji: '' }];
    dbProducts.forEach((p) => { const full = p.brand ? p.name + ' ' + p.brand : p.name; if (P[full]) P[full].c = p.category; });
    o.full = resolveCat('שוקו יטבתה');
    // תיקון ידני של המשתמש נשמר ונזכר
    const it = curList().items.find((i) => i.n === 'שוקו');
    openItemEdit(it.id); document.querySelector('#ieCat').value = 'מאפים וחטיפים'; document.querySelector('#ieSave').click();
    await new Promise((res) => setTimeout(res, 50));
    o.cm = curList().items.find((i) => i.n === 'שוקו').cm; o.mine = resolveCat('שוקו');
    curList().items = []; addItem('שוקו', ''); o.again = curList().items[0].c;
    // מוצר עם קטגוריה שלא קיימת עדיין מופיע ב"אחר" ולא נעלם
    state.group = true; curList().items = [{ id: 'x1', n: 'משהו', q: '', c: 'לא-קיים', e: '🛒', done: false, ts: 1 }]; render();
    o.shown = !!document.querySelector('#paneList .grp');
    state.group = false; curList().items = []; render();
    return o;
  });
  assert(r.alias === 'ירקות', 'עגבניה: ' + r.alias);
  assert(r.full === 'שתייה', 'שוקו יטבתה: ' + r.full);
  assert(r.cm === 1 && r.mine === 'מאפים וחטיפים' && r.again === 'מאפים וחטיפים', 'תיקון לא נזכר: ' + JSON.stringify(r));
  assert(r.shown, 'מוצר בקטגוריה לא מוכרת נעלם מהרשימה המקובצת');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('רשימות מהקהילה: רשימת השבוע למעלה, דירוג בעגלות, הוספה לרשימה שלי, וניהול בבק אופיס', async () => {
  const { ctx, page, errors } = await newPage();
  const L = (id, title, avg, n, extra) => Object.assign({ id, title, emoji: '🕯️', category: 'שבת', description: '', items: [{ n: 'חלות', q: '5' }, { n: 'יין', q: '2' }, { n: 'דגים', q: '' }],
    status: null, featured: false, week: false, author: '', is_mine: false, n, avg, score: avg, adds: 3, mine: null, created_at: '2026-10-01', updated_at: null }, extra || {});
  const D = { 'rpc:shared_lists_feed': [L('00000000-0000-0000-0000-000000000001', 'שבת ל-8 נפשות', 4.5, 10, { week: true, featured: true }), L('00000000-0000-0000-0000-000000000002', 'קניות לחנוכה <b>x</b>', 3, 2, { category: 'חגים' })] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; }, D);
  const r = await page.evaluate(async () => {
    const before = state.lists.length;
    await openCl27(); const ov = document.getElementById('cl27');
    const first = ov.querySelector('.card27'); const out = { cards: ov.querySelectorAll('.card27').length, week: first.classList.contains('week27') && first.textContent.includes('רשימת השבוע'),
      xss: !ov.querySelector('.card27 b b'), carts: ov.querySelectorAll('.pick27 [data-rate27]').length };
    ov.querySelector('[data-cat27="חגים"]').click(); await new Promise((r) => setTimeout(r, 50)); out.filtered = ov.querySelectorAll('.ls27 .card27').length;
    ov.querySelector('[data-cat27=""]').click(); await new Promise((r) => setTimeout(r, 50));
    ov.querySelector('.card27 [data-rate27="4"]').click(); await new Promise((r) => setTimeout(r, 100));
    out.rated = !!document.querySelector('#cl27 .card27 .pick27 button.on');
    document.querySelector('#cl27 .card27 [data-add27]').click(); document.querySelector('#cl27 .card27 [data-addto27="new"]').click();
    out.closed = !document.getElementById('cl27'); out.newList = state.lists.length === before + 1 && curList().name === 'שבת ל-8 נפשות' && curList().items.map((i) => i.n + i.q).join(',') === 'חלות5,יין2,דגים';
    out.parse = JSON.stringify(textItems27('• חלות × 5\nיין*2\n\nחלות'));
    return out;
  });
  assert(r.cards >= 2 && r.week, 'רשימת השבוע לא מוצגת ראשונה');
  assert(r.xss, 'שם רשימה לא מוגן מקוד');
  assert(r.carts >= 5 && r.rated, 'דירוג בעגלות לא עובד');
  assert(r.filtered === 1, 'סינון לפי נושא: ' + r.filtered);
  assert(r.closed && r.newList, 'ההוספה לרשימה חדשה לא עבדה');
  assert(r.parse === '[{"n":"חלות","q":"5"},{"n":"יין","q":"2"}]', 'פענוח המוצרים: ' + r.parse);
  D['rpc:shared_lists_feed'].forEach((x) => { x.status = 'approved'; });
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'own', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('commlists'); }, D);
  await page.waitForTimeout(700);
  const bo = await page.evaluate(() => { const m = document.querySelector('#boMain'); m.querySelector('[data-new27]').click();
    return { txt: m.textContent, nav: !!document.querySelector('#boNav [data-s="commlists"]'), ed: !!m.querySelector('.x27new [data-f="items"]'), week: !!m.querySelector('[data-week27]') }; });
  assert(bo.nav && bo.txt.includes('רשימות מהקהילה') && bo.ed && bo.week, 'הבק אופיס של רשימות מהקהילה לא נפתח כמו שצריך');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📅 מעקב תוקף · 🥇 הכשרים · 🎤 רשימה קולית · 🕯️ ערב שבת', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(() => {
    const iso = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
    stockSet('חלב', 2); expSet45('חלב', iso(1)); expSet45('יוגורט', iso(-2));
    const soon = expSoon45().map((x) => x.k).join(',');
    openExpiry45(); const sheet = document.querySelector('#v8SheetBody').textContent;
    applyKash45({ prod: { 'חלב|תנובה': ['הרב לנדא'], 'חלב|טרה': 5 } }); meData().kosher = ['הרב לנדא'];
    const k = [kashOk45(kashOf45('חלב', 'תנובה')), kashOf45('חלב', 'טרה').length];
    const v = voiceItems45('חלב לחם ביצים 2 קילו עגבניות').map((i) => i.name + (i.qty ? '×' + i.qty : '')).join(',');
    const one = voiceItems45('סיימתי קנייה').length;
    openShb45(); const shb = document.querySelector('#v8SheetBody').textContent; document.querySelector('[data-shb45ck]').click();
    return { soon, sheet: sheet.includes('פג תוקף') && sheet.includes('פג מחר'), k, v, one, shb: shb.includes('לבדוק לפני שבת'), left: shbLeft45(), total: shbItems45().length };
  });
  assert(r.soon === 'יוגורט,חלב', 'תוקף: ' + r.soon);
  assert(r.sheet, 'חלון מעקב התוקף לא מציג פג / פג מחר');
  assert(r.k[0] === true && r.k[1] === 0, 'הכשרים: ' + JSON.stringify(r.k));
  assert(r.v === 'חלב,לחם,ביצים,עגבניות×2 ק״ג', 'רשימה קולית: ' + r.v);
  assert(r.one <= 1, 'פקודה קולית התפרקה לכמה מוצרים');
  assert(r.shb && r.left === r.total - 1, 'ערב שבת: ' + JSON.stringify(r));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

if (process.env.BARCODE_Y4M) {
  await test('סריקת ברקוד (מצלמה מדומה, בלי סורק מובנה)', async () => {
    const { ctx, page } = await newPage({ camera: true });
    await page.evaluate(() => { window._got = null; openBarcodeScanner((c) => { window._got = c; }); });
    let got = null; for (let i = 0; i < 24 && !got; i++) { await page.waitForTimeout(500); got = await page.evaluate(() => window._got); }
    assert(got === '7290000066318', 'נסרק: ' + got);
    await ctx.close();
  });
}

await test('📝 פירוק ותיקון: "אפונה וגזר" נשאר מוצר אחד, "חלב ולחם" מתפרק, חומץ לא הופך לחומוס; רשימה חסרה לא מפילה את האתר', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(() => ({
    pg: parseItems('אפונה וגזר').map((x) => x.name),
    ml: parseItems('חלב ולחם').map((x) => x.name),
    mix: parseItems('אפונה וגזר וחלב').map((x) => x.name),
    vin: parseItems('חומץ').map((x) => x.name),
    typo: parseItems('שועית').map((x) => x.name),
  }));
  assert(JSON.stringify(r.pg) === '["אפונה וגזר"]', 'אפונה וגזר: ' + JSON.stringify(r.pg));
  assert(r.ml.length === 2, 'חלב ולחם: ' + JSON.stringify(r.ml));
  assert(JSON.stringify(r.mix) === '["אפונה וגזר","חלב"]', 'אפונה וגזר וחלב: ' + JSON.stringify(r.mix));
  assert(JSON.stringify(r.vin) === '["חומץ"]', 'חומץ: ' + JSON.stringify(r.vin));
  assert(JSON.stringify(r.typo) === '["שעועית"]', 'שועית: ' + JSON.stringify(r.typo));
  await page.evaluate(() => { state.active = 'nope'; render(); state.lists = []; render(); });
  assert(await page.evaluate(() => state.lists.length === 1 && state.active === state.lists[0].id), 'לא נוצרה רשימה במקום החסרה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧺 השוואת סל מלא ומחיר ליחידה: תיבות בלשונית המחירים, מה חסר בכל חנות, ומחיר לק"ג/לליטר', async () => {
  const { ctx, page, errors } = await newPage();
  const P = (product, chain, price) => ({ product, product_key: product, chain, price, currency: 'ILS', status: 'approved', created_at: new Date().toISOString() });
  const D = { prices: [P('חלב 1.5 ליטר', 'רמי לוי', 9.5), P('חלב 1.5 ליטר', 'שופרסל', 10.2), P('אורז 500 גרם', 'רמי לוי', 8), P('אורז 500 גרם', 'שופרסל', 6)] };
  const sz = await page.evaluate(() => ['חלב 1 ליטר', 'אורז 500 גרם', 'מים 6×1.5 ל', 'שוקולד 100 ג׳', 'מלפפון'].map((n) => { const z = size18(n); return z ? Math.round(z.q * 1000) / 1000 + z.u : '-'; }));
  assert(sz.join(',') === '1l,0.5kg,9l,0.1kg,-', 'גודל מתוך שם המוצר: ' + sz);
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; curList().items = []; addItem('חלב 1.5 ליטר', ''); addItem('אורז 500 גרם', ''); render(); setTab('prices'); }, D);
  assert(await page.locator('#bk18 #bk18Go').isVisible(), 'אין כפתור השוואת סל בלשונית המחירים');
  await page.click('#up18 summary');
  const ins = page.locator('#up18Rows input');
  await ins.nth(0).fill('500'); await ins.nth(1).fill('6');
  await page.locator('#up18Rows select').nth(1).selectOption('kg'); await ins.nth(2).fill('1'); await ins.nth(3).fill('10');
  const res = await page.locator('#up18Res').innerText();
  assert(/אריזה 2/.test(res) && /17%/.test(res), 'המחשבון לא מצא את הזולה: ' + res);
  await page.click('#bk18Go'); await page.waitForTimeout(300);
  const bk = await page.locator('#basketBody').innerText();
  assert(/לליטר/.test(bk) && /לק"ג/.test(bk), 'אין מחיר ליחידה בהשוואת הסל: ' + bk);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🏪 השוואת רשימה בין כל הסניפים בארץ (מהשרת שלנו): לפי עיר וקרוב אליי', async () => {
  const asked = [];
  const priceApi = (r) => {
    const u = new URL(r.request().url());
    assert(u.origin === new URL(BASE).origin && u.pathname.startsWith('/api/prices/'), 'האתר צריך לפנות לשרת המחירים דרך הדומיין שלו (/api/prices/), לא ישירות: ' + u.href);
    const path = u.pathname.replace('/api/prices', ''); asked.push(path + '?' + u.searchParams.toString());
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (path === '/cities') return json([{ city: 'בני ברק', stores: 12 }]);
    const line = (q, name, cost, regular, deal) => ({ q, qty: 1, found: true, code: '1', name, price: regular, cost, regular, deal });
    return json({ items: [{ q: 'חלב', qty: 1 }, { q: 'במבה', qty: 3 }], missing: [], stores: [
      { store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'בני ברק', address: 'השומר 4', city: 'בני ברק', km: 1.2, total: 16.5, regular: 18, found: 2,
        lines: [line('חלב', 'חלב תנובה 3%', 6.5, 6.5), line('במבה', 'במבה 80 גרם', 10, 11.5, { text: '3 ב-10' })] },
      { store: '2:2', chain: 'SHUFERSAL', chain_name: 'שופרסל', name: 'דיל', address: 'ז׳בוטינסקי 80', city: 'בני ברק', total: 19.2, regular: 19.2, found: 1,
        lines: [line('חלב', 'חלב תנובה 3%', 7.1, 7.1), { q: 'במבה', qty: 3, found: false }] }] });
  };
  const { ctx, page, errors } = await newPage({ priceApi });
  await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: 32.0807, longitude: 34.8338 });
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); curList().items = []; addItem('חלב', ''); addItem('במבה', '3'); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); render(); openBasket(); });
  await page.waitForSelector('#srvCmp .srvSt');
  const t = await page.locator('#srvCmp').innerText();
  assert(/רמי לוי/.test(t) && /שופרסל/.test(t) && /1 מתוך 2/.test(t), 'אין השוואה בין הסניפים: ' + t);
  assert(asked.some((q) => q.startsWith('/compare') && /city=%D7%91%D7%A0%D7%99/.test(q) && /items=%D7%97%D7%9C%D7%91%7C%D7%91%D7%9E%D7%91%D7%94\*3/.test(q)), 'הבקשה לשרת לא נכונה: ' + asked.join(' , '));
  await page.click('#srvNear'); await page.waitForTimeout(800);
  assert(asked.some((q) => q.startsWith('/compare') && /lat=32\.08/.test(q) && /lng=34\.83/.test(q)), 'קרוב אליי לא שלח מיקום: ' + asked.join(' , '));
  await page.locator('#srvCmp .srvSt summary .amt').first().click();
  assert(/3 ב-10/.test(await page.locator('#srvCmp .srvSt').first().innerText()), 'המבצע לא מוצג בפירוט הסניף');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('⚖️ פירות וירקות במשקל: ק״ג ויחידות נשלחים לפי משקל, מחשבון, ו"כמה יצא בקופה"', async () => {
  const asked = [];
  const priceApi = (r) => {
    const u = new URL(r.request().url()); asked.push(u.pathname.replace('/api/prices', '') + '?' + decodeURIComponent(u.searchParams.toString()));
    const kl = (q, kg, per_kg, extra) => Object.assign({ q, qty: 1, kg, found: true, code: '1', name: q + ' במשקל', price: per_kg, per_kg, weighted: true, cost: Math.round(kg * per_kg * 100) / 100, regular: Math.round(kg * per_kg * 100) / 100 }, extra || {});
    const items = (u.searchParams.get('items') || '').split('|');
    const st = (chain_name, f) => { const lines = items.map((it) => { const m = it.match(/^(.*)\*([\d.]+)k$/); return m ? kl(m[1], +m[2], 6.9 * f) : { q: it, qty: 1, found: true, code: '2', name: it, price: 5, cost: 5, regular: 5 }; });
      return { store: chain_name, chain: chain_name, chain_name, name: 'סניף מרכז', city: 'בני ברק', total: lines.reduce((a, l) => a + l.cost, 0), regular: 0, found: lines.length, lines }; };
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items: items.map((q) => ({ q, qty: 1 })), missing: [], stores: [st('רשת א', 1), st('רשת ב', 1.3)] }) });
  };
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { sb = __stub({ 'rpc:weigh_list': [{ id: 'r1', product: 'עגבניות', product_key: 'עגבניה', chain: 'רשת א', branch: 'בני ברק', kg: 1.2, units: 8, paid: 8.4, per_kg: 7, est: 8.28, source: 'manual', match_n: 2, close_n: 1, off_n: 0, my_vote: null, is_mine: false, created_at: new Date().toISOString() }] });
    authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); curList().items = []; addItem('עגבניות', '1.5 ק״ג'); addItem('מלפפון', '3'); addItem('חלב', ''); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); render(); openBasket(); });
  await page.waitForSelector('#srvCmp .srvSt');
  const q = asked.find((x) => x.startsWith('/compare')) || '';
  assert(/עגבניות\*1\.5k/.test(q) && /מלפפון\*0\.36k/.test(q) && /\|חלב/.test(q), 'הבקשה לשרת לא לפי משקל: ' + q);
  /* לוחצים על המחיר: באמצע השורה יש עכשיו את תג שעות הפתיחה (כפתור נפרד שפותח חלון) */
  await page.locator('#srvCmp .srvSt summary .amt').first().click(); await page.waitForTimeout(300);
  const t = await page.locator('#srvCmp .srvSt').first().innerText();
  assert(/1\.5 ק״ג/.test(t) && /3 יח׳ ≈ 360 גרם/.test(t) && /כמה יצא בקופה/.test(t), 'שורת המשקל לא מוצגת: ' + t);
  const share = await page.evaluate(() => document.querySelector('#srvRes')._share());
  assert(/כמה תעלה הקנייה/.test(share) && /🥇 רשת א/.test(share) && /🥈 רשת ב/.test(share) && /עגבניות 1\.5 ק״ג/.test(share) && /מלפפון 3 יח׳ ≈ 360 גרם \(משוער\)/.test(share) && /המחיר הקובע הוא בקופה/.test(share), 'טקסט השיתוף: ' + share);
  assert(await page.locator('#srvRes [data-srvshare]').isVisible(), 'אין כפתור שיתוף של הסכום');
  // ✏️ את הטקסט אפשר לשנות לפני השליחה
  await page.click('#srvRes [data-srvshare]'); await page.waitForSelector('#srvShTxt');
  assert(/🥇 רשת א/.test(await page.inputValue('#srvShTxt')), 'הטקסט לעריכה ריק');
  await page.fill('#srvShTxt', 'מי הולך לקנות?\n' + share); await page.click('#srvShGo'); await page.waitForSelector('#shpop18');
  await page.evaluate(() => closeShare18());
  assert(/7\.00.*לק״ג בקופה · .*3/.test(t), 'מה שאנשים שילמו בפועל לא מוצג: ' + t);
  // המחשבון
  await page.evaluate(() => openWeighCalc({ name: 'מלפפון', n: 4, u: 'u' }));
  assert(/4 יח׳ × ~120 גרם ≈ 480 גרם/.test(await page.locator('#wcEst').innerText()), 'אין משקל משוער במחשבון');
  await page.click('#wcGo'); await page.waitForSelector('.wg93st');
  const calc = await page.locator('#wcRes').innerText();
  assert(/רשת א/.test(calc) && /רשת ב/.test(calc) && asked.some((x) => /מלפפון\*0\.48k/.test(x)), 'המחשבון לא חישב: ' + calc);
  // כמה יצא בקופה
  await page.locator('.wg93st [data-wgrep]').first().click(); await page.waitForSelector('#wgPaid');
  await page.fill('#wgPaid', '3.40'); await page.fill('#wgKg', '0.48'); await page.dispatchEvent('#wgPaid', 'input');
  assert(/7\.08/.test(await page.locator('#wgCmp').innerText()), 'לא חישב מחיר לק״ג ממה ששולם');
  // בק אופיס: מי פרסם, מי אישר, ומה חשוד
  await page.evaluate(() => { closeSheet(); const t = new Date().toISOString(); sb = __stub({ 'rpc:admin_weigh_list': [
    { id: 'w1', product: 'מלפפון', chain: 'רמי לוי', branch: 'בני ברק', kg: 0.5, units: 4, paid: 3, per_kg: 6, est: 2.95, source: 'manual', created_at: t, user_id: 'u1', user_name: 'דוד', user_reports_day: 1, votes: [{ name: 'משה', user_id: 'u2', vote: 'match', fix: null, at: t }] },
    { id: 'w2', product: 'עגבניות', chain: 'שופרסל', branch: '', kg: 1, units: null, paid: 19, per_kg: 19, est: 6.9, source: 'receipt', created_at: t, user_id: 'u3', user_name: 'יעקב', user_reports_day: 2, votes: [{ name: 'משה', user_id: 'u2', vote: 'off', fix: 6.9, at: t }] }] });
    authUser = { id: 'own', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('weigh'); });
  await page.waitForSelector('#boMain [data-wgdel]', { timeout: 5000 });
  const bo = await page.locator('#boMain').innerText();
  assert(/דוד/.test(bo) && /משה/.test(bo) && /תואם/.test(bo) && /הפרש \+175% מהאתר/.test(bo) && /רוב אמרו "לא נכון"/.test(bo), 'בבק אופיס לא רואים מי פרסם ומי אישר: ' + bo.slice(0, 300));
  await page.check('#wgBad'); await page.waitForTimeout(100);
  assert((await page.locator('#boMain [data-wgdel]').count()) === 1, 'הסינון "רק מה שכדאי לבדוק" לא עובד');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧾 כמה עולה הרשימה: בוחרים סופר, מחיר ליד כל מוצר, סכום ותקציב בתחתית הרשימה', async () => {
  const asked = [];
  const S = { store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'בני ברק', address: 'השומר 4', city: 'בני ברק' };
  const P = { 'חלב': 6.2, 'לחם': 8.9, 'ביצים': 12.5 };
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + decodeURIComponent(u.searchParams.toString()));
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (p === '/stores') return json([S, { store: '2:2', chain: 'SHUFERSAL', chain_name: 'שופרסל', name: 'דיל', address: 'ז׳בוטינסקי 1', city: 'בני ברק' }]);
    if (p === '/prices') { const items = (u.searchParams.get('items') || '').split('|');
      return json({ store: S, items: items.map((it) => { const m = it.match(/^(.*?)(?:#(\d+))?(?:\*([\d.]+)k)?$/); const n = m[1];
        if (m[2] === '7') return { q: n, qty: 1, matches: [{ code: '7', name: 'ביצים L חופש', price: 9.9, cost: 9.9, regular: 9.9 }] };
        m[2] = m[3];
        if (m[2]) return { q: n, qty: 1, kg: +m[2], matches: [{ code: '9', name: n + ' במשקל', price: 6.9, cost: Math.round(+m[2] * 6.9 * 100) / 100, regular: 0 }] };
        return P[n] ? { q: n, qty: 1, matches: [{ code: '1', name: n + ' תנובה', price: P[n], cost: P[n], regular: P[n], deal: n === 'ביצים' ? { text: '2 ב-22' } : null }].concat(n === 'ביצים' ? [{ code: '7', name: 'ביצים L חופש', price: 9.9, cost: 9.9, regular: 9.9 }] : []) } : { q: n, qty: 1, matches: [] }; }) }); }
    if (p === '/compare') { const SH = { 'חלב': 5.5, 'לחם': 7.9, 'ביצים': 13 }; const items = (u.searchParams.get('items') || '').split('|');
      const lines = items.map((it) => { const n = it.replace(/[#*].*$/, ''); return n === 'עגבניות' ? { q: n, qty: 1, found: true, code: '8', name: 'עגבניות', price: 7.5, cost: 7.5, kg: 1 } : SH[n] ? { q: n, qty: 1, found: true, code: '3', name: n + ' שופרסל', price: SH[n], cost: SH[n] } : { q: n, qty: 1, found: false }; });
      const sh = { store: '2:2', chain: 'SHUFERSAL', chain_name: 'שופרסל', name: 'דיל', city: 'בני ברק', total: 0, found: 0, lines };
      if (!u.searchParams.get('city')) return json({ items: [], missing: [], stores: [sh] });
      // כל העיר: גם הסופר הראשי חוזר (לא סופרים אותו פעמיים), ועוד שלושה — אחד זול בביצים, אחד זול רק בעגבניות
      const ln = (prices) => items.map((it) => { const n = it.replace(/[#*].*$/, ''); return prices[n] ? { q: n, qty: 1, found: true, code: '5', name: n, price: prices[n], cost: prices[n] } : { q: n, qty: 1, found: false }; });
      return json({ items: [], missing: [], stores: [{ ...S, total: 0, found: 0, lines: ln(P) }, sh,
        { store: '4:4', chain: 'YOCHANANOF', chain_name: 'יוחננוף', name: 'מרכז', city: 'בני ברק', total: 0, found: 0, lines: ln({ 'ביצים': 7.5, 'חלב': 6.4 }) },
        { store: '5:5', chain: 'VICTORY', chain_name: 'ויקטורי', name: 'מרכז', city: 'בני ברק', total: 0, found: 0, lines: ln({ 'עגבניות': 6.5 }) }] }); }
    return json({ items: [], missing: [], stores: [] }); };
  const { ctx, page, errors } = await newPage({ priceApi, scale: process.env.SHOTS ? 2 : 1});
  const shot = async (name, bottom, dark) => { if (!process.env.SHOTS) return; await page.evaluate(([b, d]) => { document.body.classList.toggle('dark', !!d); const p = document.querySelector('#paneList'); p.scrollTop = b ? p.scrollHeight : 0; }, [bottom, dark]); await page.waitForTimeout(3000); await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); await page.evaluate(() => document.body.classList.remove('dark')); };
  await page.evaluate(() => { applyConfig('collector', { public: true }); curList().items = []; ['חלב', 'לחם'].forEach((n) => addItem(n, '')); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); setTab('list'); render(); });
  // מי שעוד לא הדליק רואה כפתור בפס העליון. אורח מקבל הצעה להירשם (כל שינוי ברשימה הוא חיפוש — לא לשרוף לו את החיפושים לניסיון)
  await page.click('#paneList [data-rt94]'); await page.waitForSelector('#rtSign');
  assert(!asked.length, 'אורח לא אמור לשלוח בקשות');
  await page.evaluate(() => { closeSheet(); authUser = { id: 'me', email: 'x@y.z' }; render(); });
  if (process.env.SHOTS) { await page.evaluate(() => { const b = document.querySelector('#paneList [data-rt94]'); b.style.outline = '3px solid #f9a825'; b.style.outlineOffset = '3px'; }); await shot('1-הכפתור-בראש-הרשימה'); await page.evaluate(() => { document.querySelector('#paneList [data-rt94]').style.outline = ''; }); }
  await page.click('#paneList [data-rt94]'); await page.waitForSelector('#rtFind');
  await page.click('#rtFind'); await page.waitForSelector('[data-rtst="1:1"]');
  await page.click('[data-rtst="1:1"]'); await page.click('[data-rtx="2:2"]'); await page.fill('#rtBud', '30');
  assert(/שופרסל/.test(await page.locator('#rtMore').innerText()), 'סופר להשוואה לא נוסף');
  if (process.env.SHOTS) { await page.waitForTimeout(3000); await page.screenshot({ path: process.env.SHOTS + '/2-בוחרים-סופר-ותקציב.png' }); }
  await page.click('#rtSave');
  await page.waitForFunction(() => /15\.10/.test((document.querySelector('#rt94') || {}).textContent || ''), null, { timeout: 5000 });
  let bar = await page.locator('#rt94').innerText();
  assert(/רמי לוי/.test(bar) && /נשארו.*14\.90/.test(bar) && /מתוך.*30/.test(bar), 'הסכום והתקציב לא מוצגים: ' + bar);
  assert((await page.locator('#paneList .rt94p').count()) === 2, 'אין מחיר ליד כל מוצר');
  assert(await page.evaluate(() => document.querySelector('#paneList').lastElementChild.id === 'rt94'), 'הפס צריך להיות בתחתית הרשימה');
  // מוסיפים — הסכום מתעדכן לבד; כשעוברים את התקציב רואים בכמה
  await page.evaluate(() => { addItem('ביצים', ''); render(); });
  await page.waitForFunction(() => /27\.60/.test((document.querySelector('#rt94') || {}).textContent || ''), null, { timeout: 5000 });
  assert(!(await page.locator('#rt94w').count()), 'עוד בתוך התקציב — אין הודעה');
  await shot('3-מחיר-ליד-כל-מוצר-וסכום-בתחתית', true);
  await page.evaluate(() => { addItem('עגבניות', ''); addItem('משהו שאין', ''); render(); });
  // פירות וירקות נכנסים בקילו כשלא כתבו כמות; שאר המוצרים — ביחידות
  const qs = await page.evaluate(() => { const g = (n) => curList().items.find((i) => i.n === n).q; return [g('עגבניות'), g('ביצים'), stepQty('1 ק״ג', 1), unit1('מלפפון'), unit1('חלב')]; });
  assert(qs[0] === '1 ק״ג' && qs[1] === '' && qs[2] === '1.5 ק״ג' && qs[3] === '1' && qs[4] === '', 'כמות ברירת מחדל לפי קילו: ' + JSON.stringify(qs));
  await page.waitForFunction(() => /34\.50/.test((document.querySelector('#rt94') || {}).textContent || ''), null, { timeout: 5000 });
  bar = await page.locator('#rt94').innerText();
  assert(/חורגים ב.*4\.50/.test(bar) && /אין מחיר ל-1/.test(bar) && await page.locator('#rt94.over').count(), 'חריגה מהתקציב: ' + bar);
  assert(await page.locator('#paneList .rt94p.deal').count() === 1, 'מבצע לא מסומן');
  assert(asked.some((x) => x.startsWith('/prices') && /store=1:1/.test(x) && /עגבניות\*1k/.test(x)), 'הבקשה לשרת: ' + asked.join(' ; '));
  // ⚠️ העגבניות העבירו את התקציב → הודעה עם הצעה זולה יותר (ביצים L ב-9.90 במקום 12.50)
  const w = await page.locator('#rt94w').innerText();
  assert(/עם עגבניות הקנייה עוברת את התקציב ב-.*4\.50/.test(w) && /ביצים L חופש/.test(w) && /9\.90/.test(w) && /חוסכים.*2\.60/.test(w), 'הודעת תקציב: ' + w);
  await page.evaluate(() => closeSheet()); // "משהו שאין" פותח שאלה לאיזו קטגוריה
  await shot('4-חריגה-מהתקציב-עם-הצעה-זולה', true); await shot('5-מצב-כהה', true, true);
  await page.click('#rt94w [data-rt94w="swap"]');
  await page.waitForFunction(() => /31\.90/.test((document.querySelector('#rt94') || {}).textContent || ''), null, { timeout: 5000 });
  assert(!(await page.locator('#rt94w').count()) && asked.some((x) => /ביצים#7/.test(x)), 'ההחלפה לא עבדה');
  // 🏪 לחלק בין סופרים: חלב זול יותר בשופרסל → מעבירים; "הכי זול לכל מוצר" מעביר גם את הלחם; "הכול ב..." מחזיר
  await page.waitForSelector('#paneList [data-rt94mv="חלב|2:2"]');
  assert(/שופרסל.*5\.50/.test(await page.locator('#paneList [data-rt94mv="חלב|2:2"]').innerText()), 'אין הצעה לחלב בשופרסל');
  assert(!(await page.locator('#paneList [data-rt94mv^="עגבניות|"]').count()), 'עגבניות יקרות יותר בשופרסל — בלי הצעה');
  await page.click('#paneList [data-rt94mv="חלב|2:2"]');
  await page.waitForFunction(() => /31\.20/.test(document.querySelector('#rt94').textContent));
  assert(await page.locator('#paneList .rt94p.away').count() === 1 && await page.locator('#paneList [data-rt94mv="חלב|"]').count() === 1, 'החלב לא סומן כשופרסל');
  assert(/חוסכים.*1\.00/.test(await page.locator('#rt94a [data-rt94a="best"]').innerText()), 'כפתור הכי זול');
  await shot('6-מחלקים-בין-סופרים', true);
  await page.click('#rt94a [data-rt94a="best"]');
  await page.waitForFunction(() => /30\.20/.test(document.querySelector('#rt94').textContent));
  const by = await page.locator('#rt94a .rt94by').innerText();
  assert(/רמי לוי.*16\.80/.test(by) && /שופרסל.*13\.40/.test(by) && /מחולק בין 2 סופרים/.test(await page.locator('#rt94').innerText()), 'פירוט לפי סופר: ' + by);
  // 📱 מסך של 5 אינץ׳: שום טקסט בפס ובשורה שמעליו לא נחתך
  await page.setViewportSize({ width: 360, height: 640 }); await page.evaluate(() => { const p = document.querySelector('#paneList'); p.scrollTop = p.scrollHeight; }); await page.waitForTimeout(300);
  const cut = await page.evaluate(() => [...document.querySelectorAll('#rt94 *, #rt94a *')].filter((e) => e.children.length === 0 && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  assert(!cut.length, 'נחתך במסך קטן: ' + cut.join(' | '));
  await shot('7-מסך-קטן-חלוקה-בין-סופרים', true);
  await page.click('#rt94a [data-rt94a="home"]');
  await page.waitForFunction(() => /31\.90/.test(document.querySelector('#rt94').textContent));
  // 🏙️ כל הסופרים בעיר: בקשה אחת לפי העיר של הסופר הראשי, והחלוקה לכל היותר ל-3 סופרים
  // 📋 לחיצה על הפס: כל המחירים בחלון אחד (בטלפון קטן קשה לראות את התגיות ליד המוצרים), ומשם להגדרות
  await page.click('#rt94'); await page.waitForSelector('#rt94sheet');
  const ps = await page.locator('#rt94sheet').innerText();
  assert(/חלב/.test(ps) && /6\.20/.test(ps) && /שופרסל.*5\.50/.test(ps) && /עגבניות/.test(ps) && /אין מחיר/.test(ps), 'חלון המחירים: ' + ps);
  await shot('10-מסך-קטן-כל-המחירים-בחלון');
  await page.click('#rt94sheet [data-rt94mv="חלב|2:2"]'); await page.waitForFunction(() => /31\.20/.test(document.querySelector('#rt94sheet .rt94sum').textContent));
  assert(await page.locator('#rt94sheet [data-rt94mv="חלב|"]').count() === 1, 'העברה מתוך החלון לא עודכנה');
  await page.click('#rt94sheet [data-rt94a="home"]'); await page.waitForFunction(() => /31\.90/.test(document.querySelector('#rt94sheet .rt94sum').textContent));
  await page.click('[data-rt94set]'); await page.waitForSelector('#rtAll');
  assert(/כל הסופרים בבני ברק/.test(await page.locator('label:has(#rtAll)').innerText()), 'אין אפשרות לכל העיר');
  await page.check('#rtAll'); assert(await page.locator('#rtMore').isHidden(), 'בכל העיר לא צריך לבחור סופרים');
  await page.click('#rtSave');
  await page.waitForFunction(() => /מול 3 סופרים בבני ברק/.test((document.querySelector('#rt94a') || {}).textContent || ''), null, { timeout: 5000 });
  assert(asked.some((x) => x.startsWith('/compare') && /city=בני[+ ]ברק/.test(x) && /online=0/.test(x)), 'לא השווה לפי עיר: ' + asked.filter((x) => x.startsWith('/compare')).join(' ; '));
  await page.waitForSelector('#paneList [data-rt94mv^="ביצים|4:4"]');
  await shot('8-כל-הסופרים-בעיר', true); await shot('9-מסך-קטן-מחירים-ליד-המוצרים');
  await page.click('#rt94a [data-rt94a="best"]');
  await page.waitForFunction(() => document.querySelectorAll('#rt94a .rt94bys').length >= 2);
  assert(await page.locator('#rt94a .rt94bys').count() <= 3, 'חילק ליותר מ-3 סופרים');
  await page.click('#rt94a [data-rt94a="home"]');
  // כיבוי — הכל נעלם
  await page.click('#rt94'); await page.click('[data-rt94set]'); await page.waitForSelector('#rtOn');
  await page.uncheck('#rtOn'); await page.click('#rtSave');
  assert(!(await page.locator('#rt94').count()) && !(await page.locator('#paneList .rt94p').count()), 'כיבוי לא מסתיר');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('✅ הכי זול לכל הרשימה: משווים רק מוצרים זהים שיש בכל החנויות', async () => {
  const line = (q, code, cost) => ({ q, qty: 1, found: true, code, name: q, price: cost, cost, regular: cost });
  const miss = (q) => ({ q, qty: 1, found: false });
  const st = (store, chain_name, lines) => ({ store, chain: chain_name, chain_name, name: 'בני ברק', city: 'בני ברק', total: lines.reduce((a, l) => a + (l.cost || 0), 0), regular: 0, found: lines.filter((l) => l.found).length, lines });
  const priceApi = (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items: [{ q: 'חלב', qty: 1 }, { q: 'לחם', qty: 1 }, { q: 'ביצים', qty: 1 }, { q: 'קפה', qty: 1 }], missing: [], stores: [
    // "זול" רק כי אין לו ביצים וקפה — בהשוואה הישנה הוא נראה הכי זול
    st('1:1', 'רשת א', [line('חלב', '1', 6), line('לחם', '2', 8), line('ביצים', '3', 12), line('קפה', '4', 30)]),
    st('2:2', 'רשת ב', [line('חלב', '1', 5), line('לחם', '2', 7), line('ביצים', '3', 13), miss('קפה')]),
    st('3:3', 'רשת ג', [line('חלב', '1', 7), line('לחם', '9', 4), line('ביצים', '3', 11), line('קפה', '4', 28)])] }) });
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { applyConfig('collector', { public: true }); curList().items = []; ['חלב', 'לחם', 'ביצים', 'קפה'].forEach((n) => addItem(n, '')); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); render(); openBasket(); });
  await page.waitForSelector('#srvCmp .fair18');
  const t = await page.locator('#srvCmp .fair18').innerText();
  assert(/הושוו 3 מתוך 4/.test(t), 'צריך להשוות חלב, לחם וביצים (קפה חסר ברשת ב): ' + t);
  assert(/הכי זול לכל הרשימה: רשת ב/.test(t), 'רשת ב הכי זולה על אותם 3 מוצרים (25 מול 26): ' + t);
  assert(!/רשת ג/.test(t), 'ברשת ג הלחם הוא מוצר אחר — לא משווים אותה על הלחם: ' + t);
  assert(/לא נכללו[^]*קפה/.test(t), 'צריך לכתוב מה לא נכלל: ' + t);
  if (process.env.SHOTS) await page.locator('#basketOverlay').screenshot({ path: process.env.SHOTS + '/fair-phone.png' });
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💰 כפתור "איפה הכי זול" ברשימה — נפתח בלשונית החנויות, והמנהל קובע אם ועד מתי', async () => {
  const priceApi = (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items: [{ q: 'חלב', qty: 1 }], missing: [], stores: [{ store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'בני ברק', city: 'בני ברק', total: 6.5, regular: 6.5, found: 1, lines: [{ q: 'חלב', qty: 1, found: true, name: 'חלב', cost: 6.5, regular: 6.5 }] }] }) });
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { applyConfig('collector', { public: true }); curList().items = []; render(); });
  await page.evaluate(() => { addItem('חלב', ''); render(); });
  assert(await page.locator('#paneList .cheap14').isVisible(), 'אין כפתור "איפה הכי זול" ברשימה');
  await page.click('#paneList .cheap14');
  await page.waitForSelector('#paneStores.on .seg [data-sview="cmp"].on');
  assert(await page.locator('.tab[data-t="prices"].on').count(), 'הלשונית לא סומנה');
  await page.fill('#cmpQ', 'חלב'); await page.press('#cmpQ', 'Enter');
  await page.waitForSelector('#basketOverlay.open #srvCmp .srvSt');
  assert(/חלב/.test(await page.locator('#basketOverlay .phead b').innerText()), 'חיפוש מוצר מהלשונית');
  await page.click('#btnCloseBasket');
  await page.evaluate(() => { addItem('חלב', ''); setTab('list'); render(); });
  assert(!(await page.locator('#paneList .buybar [data-basket]').count()), 'כפתור כפול: גם בשורת ההתקדמות וגם בבאנר');
  const promo = await page.evaluate(() => { const has = () => { render(); return !!document.querySelector('#paneList .cheap14'); };
    applyConfig('collector', { public: true, promo_off: true }); const off = has();
    applyConfig('collector', { public: true, promo_until: '2020-01-01' }); const past = has();
    applyConfig('collector', { public: true, promo_until: '2999-01-01' }); const future = has();
    return { off, past, future }; });
  assert(!promo.off && !promo.past && promo.future, 'כיבוי / תאריך: ' + JSON.stringify(promo));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🏬 הסניפים שלי: חיפוש בסניף אחד (/prices?store=) והשוואה בין כמה סניפים (/compare?stores=) — מוצר אחד וכל הסל', async () => {
  const asked = [];
  const S = [{ store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'בני ברק', address: 'השומר 4', city: 'בני ברק' }, { store: '2:2', chain: 'SHUFERSAL', chain_name: 'שופרסל', name: 'דיל', address: 'ז׳בוטינסקי 80', city: 'בני ברק' }];
  const line = (q, cost) => ({ q, qty: 1, found: true, code: '1', name: q + ' טרי', price: cost, cost, regular: cost });
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + u.searchParams.toString());
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (p === '/chains') return json([{ chain: 'RAMI_LEVY', name: 'רמי לוי' }, { chain: 'SHUFERSAL', name: 'שופרסל' }]);
    if (p === '/stores') return json(S); if (p === '/cities') return json([{ city: 'בני ברק', stores: 2 }]);
    if (p === '/prices') return json({ store: S[0], items: [{ q: 'חלב', qty: 1, matches: [{ code: '1', name: 'חלב תנובה 3%', price: 6.2, cost: 6.2, regular: 6.2 }] }] });
    const items = u.searchParams.get('items').split('|').map((q) => ({ q, qty: 1 }));
    return json({ items, missing: [], stores: [Object.assign({}, S[0], { total: 6.2 * items.length, regular: 6.2 * items.length, found: items.length, lines: items.map((i) => line(i.q, 6.2)) }), Object.assign({}, S[1], { total: 7.1 * items.length, regular: 7.1 * items.length, found: items.length, lines: items.map((i) => line(i.q, 7.1)) })] }); };
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); state.srvPicks = []; curList().items = []; addItem('חלב', ''); addItem('לחם', ''); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); storesView = 'cmp'; setTab('stores'); });
  await page.click('#myStAdd'); await page.waitForSelector('#myStRes [data-mystadd="1:1"]');
  assert(asked.some((q) => q.startsWith('/stores') && /city=/.test(q)), 'לא חיפשנו סניפים בעיר: ' + asked.join(' , '));
  await page.click('[data-mystadd="1:1"]');
  await page.fill('#myStQ', 'חלב'); await page.press('#myStQ', 'Enter'); await page.waitForSelector('#myStOut .mystres1');
  assert(asked.some((q) => q.startsWith('/prices') && /store=1%3A1/.test(q) && /items=%D7%97%D7%9C%D7%91/.test(q)), 'חיפוש בסניף אחד: ' + asked.join(' , '));
  assert(/חלב תנובה 3%/.test(await page.locator('#myStOut').innerText()), 'תוצאת החיפוש בסניף');
  await page.click('[data-mystadd="2:2"]'); asked.length = 0;
  await page.click('#myStGo'); await page.waitForSelector('#myStOut .rkrow');
  assert(asked.some((q) => q.startsWith('/compare') && /stores=1%3A1%2C2%3A2/.test(q)), 'השוואת מוצר בין סניפים: ' + asked.join(' , '));
  await page.click('#myStList'); await page.waitForSelector('#myStOut .mysttab');
  const t = await page.locator('#myStOut').innerText();
  assert(/הכי זול: רמי לוי/.test(t) && /סה"כ/.test(t), 'השוואת סל בין הסניפים: ' + t);
  assert(await page.evaluate(() => state.srvPicks.length === 2), 'הסניפים לא נשמרו');
  // גם בחלון השוואת הסל — כפתור "הסניפים שלי"
  await page.evaluate(() => { openBasket(); }); await page.waitForSelector('#basketOverlay.open #srvMine'); asked.length = 0;
  await page.click('#basketOverlay #srvMine'); await page.waitForTimeout(500);
  assert(asked.some((q) => q.startsWith('/compare') && /stores=1%3A1%2C2%3A2/.test(q)), 'הסניפים שלי בחלון הסל');
  await page.click('#btnCloseBasket');
  // יאמי עונה על מחירים מהשרת — וכשהשרת כבוי למשתמשים, חוזרת לדיווחי הקהילה
  const say = (q) => page.evaluate(async (q) => { await botReply(q); return state.bot[state.bot.length - 1].txt; }, q);
  const a = await say('כמה עולה חלב?');
  assert(/בני ברק/.test(a) && /רמי לוי/.test(a) && /קבצי המחירים/.test(a), 'יאמי לא ענתה מהשרת: ' + a);
  const b = await say('כמה עולה חלב בשופרסל');
  assert(/שופרסל/.test(b) && !/רמי לוי/.test(b), 'יאמי לא סיננה לפי רשת: ' + b);
  const c = await say('כמה עולה 3 כפול 4');
  assert(!/קבצי המחירים/.test(c), 'המחשבון נתפס כשאלת מחיר: ' + c);
  await page.evaluate(() => { authUser = null; myRole = null; applyConfig('collector', { public: false }); });
  const d = await say('כמה עולה חלב?');
  assert(!/קבצי המחירים/.test(d), 'יאמי ענתה מהשרת כשהוא כבוי למשתמשים: ' + d);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔒 מי שלא מחובר: 3 חיפושי מחירים לניסיון, ובחיפוש הרביעי מבקשים להירשם', async () => {
  const asked = [];
  const priceApi = (r) => { asked.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ q: 'x', qty: 1 }], missing: [], stores: [{ store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'א', city: 'בני ברק', total: 6, regular: 6, found: 1, lines: [{ q: 'x', qty: 1, found: true, name: 'x', cost: 6, regular: 6 }] }] }) }); };
  const { ctx, page, errors } = await newPage({ priceApi });
  const res = await page.evaluate(async () => { authUser = null; myRole = null; applyConfig('collector', { public: true }); localStorage.removeItem('yam_srv_tries');
    const out = [];
    for (const q of ['חלב', 'לחם', 'חלב', 'ביצים', 'במבה']) { try { await priceApi('/compare', { items: q, city: 'בני ברק', limit: 40 }); out.push('ok'); } catch (e) { out.push(e.message); } }
    return out; });
  assert(res.slice(0, 4).every((x) => x === 'ok'), '3 חיפושים שונים (וחזרה על חיפוש קודם) צריכים לעבוד: ' + res.join(' | '));
  assert(/להירשם|הרשמה/.test(res[4]) && asked.length === 4, 'החיפוש הרביעי לא נחסם: ' + res.join(' | ') + ' · ' + asked.length);
  assert(await page.locator('#v8Sheet.open #srvSign').isVisible(), 'אין חלון הרשמה');
  await page.evaluate(() => { localStorage.setItem('yam_srv_tries', '["a"]'); document.querySelector('#v8Sheet').classList.remove('open'); curList().items = []; storesView = 'cmp'; setTab('stores'); });
  assert(/יש לך 3 חיפושים לניסיון \(נשארו 2\)/.test(await page.locator('#paneStores').innerText()), 'אין הודעה מראש על 3 החיפושים');
  // מחובר — בלי הגבלה
  const ok = await page.evaluate(async () => { authUser = { id: 'me', email: 'x@y.z' }; try { await priceApi('/compare', { items: 'סוכר', city: 'בני ברק' }); return true; } catch (e) { return e.message; } });
  assert(ok === true, 'משתמש מחובר נחסם: ' + ok);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🏪 חיפוש לפי רשת: "רק אושר עד" — מוצר אחד וכל הסל (chain=), ויאמי לא מושפעת', async () => {
  const asked = [];
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + u.searchParams.toString());
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (p === '/chains') return json([{ chain: 'OSHER_AD', name: 'אושר עד' }, { chain: 'RAMI_LEVY', name: 'רמי לוי' }]);
    if (p === '/cities') return json([]);
    const ch = u.searchParams.get('chain'); const items = u.searchParams.get('items').split('|').map((q) => ({ q, qty: 1 }));
    const all = [['OSHER_AD', 'אושר עד', 6], ['RAMI_LEVY', 'רמי לוי', 6.5]].filter((x) => !ch || x[0] === ch);
    return json({ items, missing: [], stores: all.map((x, i) => ({ store: i + ':1', chain: x[0], chain_name: x[1], name: 'בני ברק', city: 'בני ברק', total: x[2], regular: x[2], found: items.length, lines: items.map((it) => ({ q: it.q, qty: 1, found: true, name: it.q, cost: x[2], regular: x[2] })) })) }); };
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); state.srvChain = ''; curList().items = []; addItem('חלב', ''); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); storesView = 'cmp'; setTab('stores'); });
  await page.waitForSelector('#cmpChain option[value="OSHER_AD"]', { state: 'attached' });
  asked.length = 0; await page.selectOption('#cmpChain', 'OSHER_AD'); await page.waitForSelector('#cmpList #srvCmp .srvSt');
  assert(asked.some((q) => q.startsWith('/compare') && /chain=OSHER_AD/.test(q)), 'הסל לא חיפש רק ברשת: ' + asked.join(' , '));
  assert(!/רמי לוי/.test((await page.locator('#cmpList .srvSt').allInnerTexts()).join(' ')), 'הסל מראה רשת אחרת');
  await page.fill('#cmpQ', 'חלב'); asked.length = 0; await page.click('#cmpGo'); await page.waitForSelector('#basketOverlay.open #srvCmp .srvSt');
  assert(asked.some((q) => q.startsWith('/compare') && /chain=OSHER_AD/.test(q)), 'מוצר אחד לא חיפש רק ברשת');
  assert(/רק באושר עד/.test(await page.locator('#basketOverlay .phead').innerText()), 'הכותרת לא אומרת באיזו רשת');
  await page.click('#btnCloseBasket');
  asked.length = 0; await page.evaluate(async () => { await yamiSrvPrice('כמה עולה חלב'); });
  assert(asked.some((q) => q.startsWith('/compare')) && !asked.some((q) => /chain=/.test(q)), 'יאמי הושפעה מבחירת הרשת: ' + asked.join(' , '));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧹 סידור: 💬 צ\'אט ושיתוף האתר בראש המסך (בלי כפילות בתפריט ⚙️), ושורת המוצרים המהירים בלי ✕ — לחיצה ארוכה לעריכה', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { state.stats = { 'חלב': 5, 'לחם': 4, 'ביצים': 3 }; state.hideFavs = false; state.favHidden = []; curList().items = []; setTab('list'); render(); });
  assert(await page.locator('#btnChat').isVisible() && await page.evaluate(() => document.querySelector('#btnChat').nextElementSibling === document.querySelector('#btnBell')), 'הצ\'אט לא בראש המסך ליד הפעמון');
  assert(await page.locator('#btnShareSite').isVisible(), '"שתפו אותי" לא מופיע ליד הפעמון');
  await page.click('#btnMenu');
  assert(!(await page.locator('#miShareSite').count()) && !(await page.locator('#miNotif').isVisible()), 'שיתוף / התראות עדיין כפולים בתפריט');
  assert(!(await page.locator('#miChatSite').isVisible()), 'הצ\'אט עדיין כפול בהגדרות (יש אותו בראש המסך ובאזור האישי)');
  await page.evaluate(() => document.querySelector('#btnMenu').click()); // בעיצוב 2.0 ההגדרות הן עמוד מלא (סגירה בחץ חזרה)
  assert(!(await page.locator('#favs .favx').count()) && !(await page.locator('#favs .favhide').count()), 'יש ✕ בשורת המוצרים המהירים');
  const bb = await page.locator('#favs [data-fav="לחם"]').boundingBox();
  await page.mouse.move(bb.x + 5, bb.y + 5); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(200);
  assert(await page.locator('#v8Sheet.open [data-favrm="לחם"]').count(), 'לחיצה ארוכה לא פתחה עריכה');
  assert(!(await page.evaluate(() => curList().items.length)), 'לחיצה ארוכה הוסיפה לרשימה');
  await page.click('#v8Sheet [data-favrm="לחם"]');
  assert(!(await page.locator('#favs [data-fav="לחם"]').count()), 'ההורדה מהשורה לא עבדה');
  await page.click('#v8Sheet [data-favback="לחם"]');
  assert(await page.locator('#favs [data-fav="לחם"]').count(), 'ההחזרה לשורה לא עבדה');
  await page.evaluate(() => document.querySelector('#v8Sheet').classList.remove('open'));
  await page.click('#favs [data-fav="חלב"]');
  assert(await page.evaluate(() => curList().items.some((i) => i.n === 'חלב')), 'לחיצה רגילה לא הוסיפה');
  // הודעה חדשה בצ'אט: המספר על 💬 בראש המסך
  await page.evaluate(() => { const b = document.querySelector('#chatBadge'); b.hidden = false; b.textContent = '2'; }); await page.waitForTimeout(100);
  assert(await page.locator('#chatBadge').isVisible(), 'אין סימון להודעה חדשה על 💬');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👁️ בק אופיס שולט מה המשתמשים רואים: כבוי = רק מנהל רואה (מצב בדיקה), ורשת מוסתרת לא מוצגת', async () => {
  const asked = [];
  const priceApi = (r) => { asked.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items: [{ q: 'חלב', qty: 1 }], missing: [], stores: [
    { store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'א', city: 'בני ברק', total: 6, regular: 6, found: 1, lines: [] },
    { store: '2:2', chain: 'SHUFERSAL', chain_name: 'שופרסל', name: 'ב', city: 'בני ברק', total: 7, regular: 7, found: 1, lines: [] }] }) }); };
  const { ctx, page, errors } = await newPage({ priceApi, viewport: { width: 1366, height: 820 } });
  // משתמש רגיל, המתג כבוי (ברירת המחדל): לא רואה כלום חדש
  const user = await page.evaluate(() => { authUser = null; myRole = null; srvCfg = null; curList().items = []; addItem('חלב', ''); render(); return { card: !!document.querySelector('#paneList .cheap14'), btn: !!document.querySelector('#paneList .buybar [data-basket]') }; });
  assert(!user.card && !user.btn, 'משתמש רגיל רואה את ההשוואה כשהמתג כבוי: ' + JSON.stringify(user));
  // השרת לא עונה (עוד לא הותקן): הודעה ברורה בעברית ולא "Failed to fetch"
  const down = await page.evaluate(async () => { const f = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); try { await priceApi('/health'); return ''; } catch (e) { return e.message; } finally { window.fetch = f; } });
  assert(/שרת המחירים לא זמין/.test(down), 'הודעה כשהשרת לא עונה: ' + down);
  // מנהל, המתג כבוי: רואה, עם הודעת מצב בדיקה, ורשת מוסתרת לא מופיעה
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; applyConfig('collector', { public: false, hidden: ['RAMI_LEVY'] }); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); render(); });
  await page.evaluate(() => { storesView = 'cmp'; setTab('stores'); });
  await page.waitForSelector('#cmpList #srvCmp .srvSt');
  const t = await page.locator('#srvCmp').innerText();
  assert(/מצב בדיקה/.test(t) && /שופרסל/.test(t) && !/רמי לוי/.test(t), 'מצב בדיקה / רשת מוסתרת: ' + t);
  assert(asked.some((u) => /exclude=RAMI_LEVY/.test(u)), 'לא ביקשנו מהשרת להסתיר את הרשת');
  // לשונית החנויות: "💰 איפה הכי זול" ראשון, ומוצר אחד בכל הסניפים
  await page.evaluate(() => { setTab('stores'); });
  await page.waitForSelector('#paneStores .seg [data-sview="cmp"].on');
  assert(await page.locator('#paneStores #cmpList #srvCmp').count(), 'אין השוואת כל הרשימה בלשונית החנויות');
  await page.fill('#cmpQ', 'חלב'); asked.length = 0; await page.click('#cmpGo');
  await page.waitForSelector('#basketOverlay.open #srvCmp .srvSt');
  assert(asked.some((u) => /\/compare/.test(u) && /items=%D7%97%D7%9C%D7%91(&|$)/.test(u)), 'חיפוש מוצר לא פנה לשרת: ' + asked.join(' , '));
  assert(/חלב/.test(await page.locator('#basketOverlay .phead b').innerText()), 'כותרת חיפוש המוצר');
  await page.click('#btnCloseBasket');
  await page.evaluate(() => setTab('list'));
  // הבק אופיס: מתג ראשי + עמודת "מוצג למשתמשים", ושמירה
  const saved = await page.evaluate(async () => {
    const base = __stub({ collector_status: [{ chain: 'SHUFERSAL', name: 'שופרסל', stores: 300, items: 9000, last_ok: new Date().toISOString(), error: '' }] });
    const cfgRow = { value: { public: false, hidden: ['RAMI_LEVY'], chains: {} } };
    sb = Object.assign({}, base, { from: (n) => n !== 'site_config' ? base.from(n) : { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: cfgRow, error: null }) }) }), upsert: (row) => { window.__saved = row; return Promise.resolve({ error: null }); } } });
    window.uiConfirm = async () => true; openBO('prices'); await new Promise((r) => setTimeout(r, 1200));
    const box = document.querySelector('#colCard');
    const rami = box.querySelector('tr[data-col="RAMI_LEVY"] [data-colshow]'), shu = box.querySelector('tr[data-col="SHUFERSAL"] [data-colshow]');
    const before = { pub: box.querySelector('#colPublic').checked, rami: rami.checked, shu: shu.checked };
    box.querySelector('#colPublic').checked = true; rami.checked = true; shu.checked = false;
    box.querySelector('[data-colseg="feed"]').checked = false; box.querySelector('[data-colseg="dir"]').checked = false;
    box.querySelector('#colPromoUntil').value = '2026-11-01';
    box.querySelector('#colSave').click(); await new Promise((r) => setTimeout(r, 300));
    return { before, v: window.__saved && window.__saved.value };
  });
  assert(!saved.before.pub && !saved.before.rami && saved.before.shu, 'הבק אופיס לא מציג את ההגדרה: ' + JSON.stringify(saved.before));
  assert(saved.v && saved.v.public === true && JSON.stringify(saved.v.hidden) === '["SHUFERSAL"]' && JSON.stringify(saved.v.stores_off) === '["feed","dir"]' && saved.v.promo_off === false && saved.v.promo_until === '2026-11-01', 'השמירה: ' + JSON.stringify(saved.v));
  // מה שהמנהל הסתיר לא מופיע בלשונית החנויות; ביגוד וחתונה נשאר
  const segs = await page.evaluate(() => { document.querySelector('#bo').classList.add('hidden'); applyConfig('collector', { public: true, stores_off: ['feed', 'dir'] }); setTab('stores'); return Array.from(document.querySelectorAll('#paneStores .seg [data-sview]')).map((b) => b.dataset.sview).join(','); });
  assert(segs === 'cmp,prices,upd,branches,clothing', 'הכפתורים בלשונית החנויות: ' + segs);
  // לשונית אחת "מחירים וחנויות": מעבר בין דיווחי המחירים לחלקי החנויות בשורת כפתורים אחת; ♿ נשארת צפה (חובה)
  const mg = await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.tabs .tab[data-t]')).filter((b) => !b.hidden).map((b) => b.dataset.t).join(','); // כפתור הקבלה (data-x) הוא פעולה, לא לשונית
    document.querySelector('#paneStores .seg [data-sview="prices"]').click();
    const onPrices = document.querySelector('#panePrices').classList.contains('on') && !!document.querySelector('#panePrices > .seg.mg [data-sview="prices"].on');
    const tabOn = document.querySelector('.tab[data-t="prices"]').classList.contains('on');
    document.querySelector('#panePrices > .seg.mg [data-sview="clothing"]').click();
    const onClothing = document.querySelector('#paneStores').classList.contains('on') && !!document.querySelector('#paneStores .seg [data-sview="clothing"].on');
    setTab('list'); document.querySelector('.tab[data-t="prices"]').click();
    const back = document.querySelector('#paneStores').classList.contains('on');
    return { tabs, onPrices, tabOn, onClothing, back, fab: !!document.querySelector('#a11yFab'), a11y: !!document.querySelector('.hbtn#a11yBtn') };
  });
  assert(mg.tabs === 'list,prices,home,hist' && mg.onPrices && mg.tabOn && mg.onClothing && mg.back && mg.fab && !mg.a11y, 'לשונית מחירים וחנויות: ' + JSON.stringify(mg));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📑 שכפול רשימה (מהרשימות ומההיסטוריה) + 💬 שליחה בוואטסאפ כטקסט מסודר, במקום אחד', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    ['חלב', 'עגבניות', 'לחם'].forEach((n) => addItem(n, n === 'חלב' ? '2' : ''));
    curList().items.find((i) => i.n === 'לחם').done = true;
    document.querySelector('#btnShare').click();
    const wa = decodeURIComponent(document.querySelector('#shWa').href.split('text=')[1]);
    const inSend = !!document.querySelector('#shSend #shWa') && !!document.querySelector('#shSend #shCopy') && !document.querySelector('#shSend #shBackup');
    const lists0 = state.lists.length; const src = curList();
    window.uiPrompt = async () => ''; document.querySelector('#chips [data-dup]').click(); await new Promise((r) => setTimeout(r, 0));
    const copy = curList();
    state.history.unshift({ ts: Date.now(), listName: 'שבת', items: [{ n: 'יין', q: '', e: '🍷' }, { n: 'חלות', q: '2', e: '🍞' }] });
    setTab('hist'); renderHist(); document.querySelector('#paneHist [data-hdup="0"]').click(); await new Promise((r) => setTimeout(r, 0));
    const fromHist = curList();
    return { wa, inSend, lists: state.lists.length - lists0, copyName: copy.name, copyIds: copy.items.every((i) => !src.items.some((x) => x.id === i.id)), copyDone: copy.items.some((i) => i.done), copyN: copy.items.length, hist: fromHist.name + ':' + fromHist.items.map((i) => i.n + i.q).join(',') };
  });
  assert(r.inSend, 'כפתורי השליחה לא מקובצים יחד');
  assert(/\*/.test(r.wa) && r.wa.includes('חלב × 2') && r.wa.includes('כבר נקנה') && r.wa.includes('🥕'), 'טקסט וואטסאפ: ' + r.wa);
  assert(r.lists === 2 && r.copyName.includes('עותק') && r.copyIds && !r.copyDone && r.copyN === 3, 'שכפול: ' + JSON.stringify(r));
  assert(r.hist === 'שבת (עותק):יין,חלות2', 'מההיסטוריה: ' + r.hist);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

// מצב לא מקוון בחנות: בלי קליטה רואים, מסמנים ומוסיפים; כשהקליטה חוזרת — הכל נשלח ומתמזג עם מה שהמשפחה הוסיפה
const SHOTS = process.env.SHOTS_DIR || '';
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
await test('📴 מצב לא מקוון: בלי קליטה מסמנים ומוסיפים, וכשהקליטה חוזרת הכל נשלח ומתמזג', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => {
    const l = curList(); l.name = 'סופר'; l.items = [];
    ['חלב', 'לחם', 'ביצים', 'עגבניות'].forEach((n) => addItem(n));
    window.__ups = [];
    const lid = l.id;
    /* בענן: בזמן שלא הייתה קליטה, מישהו מהמשפחה הוסיף "קפה" */
    window.__remote = { lists: [{ id: lid, name: 'סופר', created: l.created, items: JSON.parse(JSON.stringify(l.items)).concat([{ id: 'fam1', n: 'קפה', q: '', c: 'אחר', done: false, ts: Date.now() + 1000 }]) }] };
    const q = (res) => { const c = { select() { return c; }, eq() { return c; }, maybeSingle() { return Promise.resolve(res()); }, update(d) { window.__ups.push(d); return { eq: () => Promise.resolve({ error: null }) }; } }; return c; };
    sb = window.__stub({}); const from = sb.from; sb.from = (n) => n === 'rooms' ? q(() => ({ data: { data: window.__remote }, error: null })) : from(n);
    authUser = { id: 'me', email: 'x@y.z' }; state.user.id = 'me'; delete state.user.offline; state.room = 'R1'; cloudOn = true; setTab('list'); render();
  });
  await ctx.setOffline(true); await page.waitForTimeout(300);
  await page.evaluate(() => { const l = curList(); const i = l.items.find((x) => x.n === 'לחם'); i.done = true; i.ts = Date.now(); save(); render(); addItem('גבינה'); });
  await page.waitForTimeout(1000);
  const off = await page.evaluate(() => ({ ups: window.__ups.length, pend: offPending, bar: document.querySelector('#offBar').textContent, vis: getComputedStyle(document.querySelector('#offBar')).display !== 'none', has: curList().items.map((i) => i.n + (i.done ? '✓' : '')) }));
  assert(off.ups === 0, 'בלי קליטה ניסה לשלוח לענן');
  assert(off.pend >= 2 && off.vis && /אין (קליטה|אינטרנט)/.test(off.bar) && /יישלחו/.test(off.bar), 'הפס לא מראה שאין קליטה: ' + off.bar);
  assert(off.has.includes('לחם✓') && off.has.includes('גבינה'), 'הסימון/ההוספה בלי קליטה לא נשמרו: ' + off.has);
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('yamh_app_v1')).lists.some((l) => l.items.some((i) => i.n === 'גבינה'))), 'לא נשמר בטלפון');
  await shot(page, '1-בחנות-בלי-קליטה');
  await ctx.setOffline(false); await page.waitForTimeout(1800);
  const on = await page.evaluate(() => ({ ups: window.__ups.length, pend: offPending, bar: document.querySelector('#offBar').textContent, pushed: (window.__ups[window.__ups.length - 1] || { data: {} }).data.lists, has: curList().items.map((i) => i.n + (i.done ? '✓' : '')) }));
  assert(on.ups >= 1 && on.pend === 0, 'כשהקליטה חזרה לא נשלח לענן');
  const names = on.pushed[0].items.map((i) => i.n + (i.done ? '✓' : ''));
  assert(names.includes('לחם✓') && names.includes('גבינה') && names.includes('קפה'), 'המיזוג לא נכון: ' + names);
  assert(on.has.includes('קפה'), 'מה שהמשפחה הוסיפה לא הופיע');
  assert(/סונכרנה/.test(on.bar), 'אין הודעה שהרשימה סונכרנה: ' + on.bar);
  await shot(page, '2-הקליטה-חזרה-סונכרן');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📴 נכנסים בלי קליטה ותוקף הכניסה צריך חידוש — לא מוציאים מהחשבון, הרשימה נפתחת', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  await ctx.route(/supabase\.(co|js)/, (r) => r.abort());
  await ctx.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await ctx.addInitScript(STUB);
  await ctx.addInitScript(() => {
    localStorage.setItem('yam_tour165', '1');
    if (!localStorage.getItem('yamh_app_v1')) localStorage.setItem('yamh_app_v1', JSON.stringify({ user: { id: 'me', name: 'בודק', email: 'x@y.z' }, lists: [{ id: 'L1', name: 'סופר', created: 1, items: [{ id: 'a', n: 'חלב', q: '', c: 'מוצרי חלב', done: false, ts: 1 }] }], active: 'L1' }));
    window.supabase = { createClient: () => { const c = window.__stub({}); c.auth.getSession = () => Promise.resolve({ data: { session: null }, error: { message: 'Failed to fetch' } }); return c; } };
  });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE); await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({ login: document.querySelector('#login').classList.contains('open'), user: state.user && state.user.id, items: curList().items.map((i) => i.n) }));
  assert(!r.login, 'נפתח מסך כניסה במקום הרשימה');
  assert(r.user === 'me' && r.items.includes('חלב'), 'המשתמש או הרשימה נמחקו');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📴 האתר עצמו נפתח בלי קליטה (רענון בחנות) — מהעותק השמור בטלפון', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { curList().items = []; addItem('שמן'); });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForTimeout(1500);
  assert(await page.evaluate(() => !!navigator.serviceWorker.controller), 'ה-service worker לא פעיל');
  /* משתמש מחובר שתוקף הכניסה שלו נגמר — בלי קליטה אי אפשר לחדש אותו */
  await page.evaluate(() => { state.user = { id: 'me', name: 'בודק', email: 'x@y.z' }; _localSave(); });
  await ctx.setOffline(true);
  await page.reload(); await page.waitForTimeout(2500);
  const r = await page.evaluate(() => ({ login: document.querySelector('#login').classList.contains('open'), items: curList().items.map((i) => i.n), bar: document.querySelector('#offBar').textContent }));
  assert(r.items.includes('שמן'), 'הרשימה לא נפתחה בלי קליטה');
  assert(!r.login, 'בלי קליטה נפתח מסך כניסה במקום הרשימה');
  assert(/אין (קליטה|אינטרנט)/.test(r.bar), 'אין פס "אין קליטה"');
  await shot(page, '3-רענון-בלי-קליטה');
  await ctx.setOffline(false);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🕯️ זמני שבת לפי העיר שבאזור האישי (גם בכתיב אחר וגם מהכתובת למשלוח), ושמירת שפה לא דורסת את העיר', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(() => {
    const out = {};
    state.city = 'ירושלים'; state.me = { address: {}, stores: [], orders: [], providers: [], city: 'בני-ברק' };
    out.spelled = shabbatTimes(userCity()).city;
    state.me.city = 'ב"ב'; out.alias = userCity();
    state.me.city = ''; state.me.address = { city: 'בני ברק' }; out.addr = userCity();
    state.me = { address: {}, stores: [], orders: [], providers: [], city: 'ירושלים' };
    openMe('info'); document.getElementById('maCity').value = 'בני ברק'; document.getElementById('meSaveAddr').click();
    out.afterAddr = [state.me.city, state.city, zmanimLoc().name];
    openIntl(); document.getElementById('ilSave').click();
    out.afterIntl = state.me.city;
    return out;
  });
  assert(r.spelled === 'בני ברק', 'בני-ברק עם מקף הוצג כ-' + r.spelled);
  assert(r.alias === 'בני ברק', 'ב"ב לא זוהה: ' + r.alias);
  assert(r.addr === 'בני ברק', 'העיר בכתובת למשלוח לא נלקחה: ' + r.addr);
  assert(r.afterAddr.every((x) => x === 'בני ברק'), 'שמירת כתובת בבני ברק לא עדכנה את העיר: ' + r.afterAddr);
  assert(r.afterIntl === 'בני ברק', 'שמירת שפה ומטבע דרסה את העיר ל-' + r.afterIntl);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🪟 "רשימה חדשה" ושאר השאלות נפתחים בחלון של האתר ולא בחלון של הדפדפן', async () => {
  // הקוד נמצא ב-index.html ובקבצים js/*.js
  const src = [fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '')]
    .concat(fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'))).join('\n');
  const left = (src.match(/[^.\w$](prompt|confirm|alert)\(/g) || []);
  assert(!left.length, 'נשארו חלונות דפדפן בקוד: ' + left.join(' '));
  const { ctx, page, errors } = await newPage();
  let native = 0; page.on('dialog', (d) => { native++; d.dismiss().catch(() => {}); });
  await page.click('#chips [data-new]');
  await page.waitForSelector('.uid30 input');
  await page.fill('.uid30 input', 'קניות לשבת'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const r = await page.evaluate(() => ({ open: !!document.querySelector('.uid30'), name: curList().name }));
  assert(!native && !r.open && r.name === 'קניות לשבת', 'רשימה חדשה: ' + JSON.stringify({ native, ...r }));
  const c = await page.evaluate(async () => { const p = uiConfirm('למחוק?'); await new Promise((r) => setTimeout(r, 50)); document.querySelector('.uid30 .u30no').click(); return await p; });
  assert(c === false, 'ביטול לא החזיר "לא"');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📍 מחיר אוטומטי מקבצי הרשת: כתוב "כל הסניפים", וכפתור "לפי עיר" מראה את המחיר בכל סניף עם העיר', async () => {
  let asked = '';
  const api = (r) => { const u = new URL(r.request().url()); if (u.pathname.endsWith('/compare')) asked = u.searchParams.get('items') + '|' + u.searchParams.get('city');
    const st = (store, chain_name, name, address, city, price) => ({ store, chain: 'X', chain_name, name, address, city, total: price, regular: price, found: 1, lines: [{ q: 'במבה', qty: 1, found: true, code: '7290000066318', name: 'במבה 80 גרם', price, cost: price, regular: price }] });
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(u.pathname.endsWith('/compare') ? { items: [{ q: 'במבה', qty: 1 }], missing: [], stores: [st('1:1', 'אושר עד', 'אשדוד', 'הבנים 4', 'אשדוד', 4.9), st('2:7', 'רמי לוי', 'סניף 7', 'שבטי ישראל 2', 'אשדוד', 5.2)] } : []) }); };
  const { ctx, page, errors } = await newPage({ priceApi: api });
  const now = new Date().toISOString();
  const D = { prices: [{ id: 'c1', product: 'במבה', product_key: 'במבה', chain: 'רמי לוי', branch: '', price: 5.4, currency: 'ILS', barcode: '7290000066318', verified: true, by_id: null, status: 'approved', created_at: now },
    { id: 'u1', product: 'במבה', product_key: 'במבה', chain: 'אושר עד', branch: 'אשדוד', price: 4.9, currency: 'ILS', verified: false, by_id: 'u1', status: 'approved', created_at: now }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); state.city = 'אשדוד'; setTab('prices'); }, D);
  await page.fill('#priceSearchInput', 'במבה'); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
  const r = await page.evaluate(() => [...document.querySelectorAll('#priceResults .price-row[data-pid]')].map((x) => ({ id: x.dataset.pid, where: x.querySelector('.pr-branch').textContent, city: !!x.querySelector('[data-prcity]'), waze: !!x.querySelector('a[title="Waze"]') })));
  const c1 = r.find((x) => x.id === 'c1'), u1 = r.find((x) => x.id === 'u1');
  assert(c1 && /כל הסניפים/.test(c1.where) && c1.city && !c1.waze, 'מחיר אוטומטי: ' + JSON.stringify(r));
  assert(u1 && u1.where === 'אשדוד' && !u1.city && u1.waze, 'מחיר של משתמש: ' + JSON.stringify(r));
  if (process.env.SHOTS_DIR) { await page.evaluate(() => document.querySelector('#priceResults').scrollIntoView()); await page.screenshot({ path: process.env.SHOTS_DIR + '/1-מחירים-כל-הסניפים.png' }); }
  await page.click('#priceResults [data-prcity]'); await page.waitForTimeout(900);
  const b = await page.evaluate(() => [...document.querySelectorAll('#srvRes .srvSt summary')].map((x) => x.textContent));
  assert(asked.startsWith('במבה#7290000066318|') && b.length === 2 && b.every((t) => /אשדוד/.test(t)), 'לפי עיר: ' + asked + ' ' + JSON.stringify(b));
  if (process.env.SHOTS_DIR) await page.screenshot({ path: process.env.SHOTS_DIR + '/2-לפי-עיר.png' });
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🏪 חנות קטנה: מחיר שהחנות העלתה מסומן "דווח ע״י החנות", ובהצטרפות חובה לאשר תנאים והדיוור השיווקי רשות', async () => {
  const { ctx, page, errors } = await newPage();
  const now = new Date().toISOString();
  const D = { prices: [{ id: 'c1', product: 'במבה', product_key: 'במבה', chain: 'רמי לוי', branch: '', price: 5.4, currency: 'ILS', verified: true, by_id: null, status: 'approved', created_at: now },
    { id: 's1', product: 'במבה', product_key: 'במבה', chain: 'המכולת של משה', branch: 'בני ברק', price: 4.5, currency: 'ILS', verified: true, by_id: 'own1', status: 'approved', created_at: now }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'x@y.z' }; setTab('prices'); }, D);
  await page.fill('#priceSearchInput', 'במבה'); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
  const b = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#priceResults .price-row[data-pid]')].map((x) => [x.dataset.pid, (x.querySelector('.verified') || {}).textContent || ''])));
  assert(/דווח ע״י החנות/.test(b.s1 || '') && /רשמי/.test(b.c1 || '') && !/החנות/.test(b.c1 || ''), 'סימון מקור המחיר: ' + JSON.stringify(b));
  if (process.env.SHOTS_DIR) { await page.evaluate(() => document.querySelector('#priceResults').scrollIntoView()); await page.screenshot({ path: process.env.SHOTS_DIR + '/1-מחיר-שהחנות-דיווחה.png' }); }
  const sent = await page.evaluate(async () => { window.__ins = []; const s0 = sb.from; sb.from = (n) => { const q = s0(n); if (n === 'business_requests') return new Proxy(q, { get(t, p) { if (p === 'insert') return (rec) => { window.__ins.push(rec); return Promise.resolve({ data: null, error: null }); }; return t[p]; } }); return q; };
    window.setAccountType = async () => {}; await openBizJoin(); await new Promise((r) => setTimeout(r, 300));
    document.querySelector('#bjBiz').value = 'המכולת של משה'; document.querySelector('#bjPhone').value = '0501234567';
    document.querySelector('#bjSend').click(); await new Promise((r) => setTimeout(r, 200)); const before = window.__ins.length;
    document.querySelector('#bjTerms').checked = true; return before; });
  assert(sent === 0, 'אפשר היה לשלוח בלי לאשר את התנאים');
  assert(await page.evaluate(() => !document.querySelector('#bjMkt').checked && !!document.querySelector('#bjTerms + span a[href="/terms.html#biz"]')), 'הדיוור השיווקי מסומן מראש / אין קישור לתנאים');
  if (process.env.SHOTS_DIR) { await page.evaluate(() => document.querySelector('#bjTerms').scrollIntoView({ block: 'center' })); await page.waitForTimeout(3500); await page.screenshot({ path: process.env.SHOTS_DIR + '/2-טופס-הצטרפות-עסק.png' }); }
  await page.evaluate(async () => { document.querySelector('#bjSend').click(); await new Promise((r) => setTimeout(r, 300)); });
  const rec = await page.evaluate(() => window.__ins[0]);
  assert(rec && rec.terms_ok === true && rec.marketing_ok === false, 'מה שנשלח: ' + JSON.stringify(rec));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔎 כל חיפוש ב"איפה הכי זול" נספר, ובבק אופיס ← 💰 מחירים רואים כמה חיפשו ומה הכי מחפשים', async () => {
  const api = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(new URL(r.request().url()).pathname.endsWith('/chains') ? [] : { items: [{ q: 'חלב', qty: 1 }], stores: [], missing: [] }) });
  const { ctx, page, errors } = await newPage({ priceApi: api });
  const D = { 'rpc:admin_price_search_stats': { total: 57, users: 9, guests: 14, single: 41, lists: 16, yami: 6, repeat: 7, modes: { city: 40, near: 10, mine: 7 },
    days: [{ day: '2026-10-25', n: 12, people: 6 }, { day: '2026-10-27', n: 20, people: 9 }], top: [{ q: 'חלב', n: 18, single: 11, people: 12 }, { q: 'במבה', n: 9, single: 4, people: 7 }],
    cities: [{ city: 'בני ברק', n: 30 }], recent: [{ at: '2026-10-27T09:00:00Z', name: '<b>משה</b>', guest: false, staff: false, mode: 'city', src: 'yami', city: 'בני ברק', items: ['חלב'], n: 1 }] } };
  const calls = await page.evaluate(async (D) => { window.__rpc = []; sb = __stub(D); const r0 = sb.rpc; sb.rpc = (n, a) => { window.__rpc.push([n, a]); return r0(n, a); };
    authUser = null; applyConfig('collector', { public: true });
    await priceApi('/compare', { items: 'חלב|במבה*3', city: 'בני ברק', limit: 40 });
    await priceApi('/compare', { items: 'חלב|במבה*3', city: 'בני ברק', limit: 40 }); // אותו חיפוש שוב מיד — לא נספר פעמיים
    authUser = { id: 'me', email: 'x@y.z' }; await priceApi('/prices', { store: '1:39', items: 'לחם' });
    await priceApi('/cities', { q: 'בני' });
    await yamiSrvPrice('כמה עולה במבה');
    await new Promise((r) => setTimeout(r, 50)); return window.__rpc.filter((x) => x[0] === 'price_search_log').map((x) => x[1]); }, D);
  assert(calls.length === 3 && calls[2].p_src === 'yami' && calls[2].p_items.join() === 'במבה' && calls[0].p_src === 'site', 'חיפוש דרך יאמי: ' + JSON.stringify(calls[2]));
  assert(calls.length === 3, 'מספר החיפושים שנספרו: ' + JSON.stringify(calls));
  assert(calls[0].p_items.join() === 'חלב,במבה' && calls[0].p_mode === 'city' && calls[0].p_city === 'בני ברק' && /^[0-9a-f-]{36}$/.test(calls[0].p_guest || ''), 'חיפוש של אורח: ' + JSON.stringify(calls[0]));
  assert(calls[1].p_mode === 'store' && calls[1].p_guest === null && calls[1].p_items.join() === 'לחם', 'חיפוש של משתמש רשום: ' + JSON.stringify(calls[1]));
  await page.evaluate(() => { authUser = { id: 'own', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('prices'); }); await page.waitForTimeout(700);
  const r = await page.evaluate(() => { const c = document.querySelector('#psCard'); return c && { tiles: c.querySelectorAll('.pstile').length, txt: c.textContent, bars: c.querySelectorAll('.psday').length, xss: !!c.querySelector('td b b') }; });
  assert(r && r.tiles === 5 && r.txt.includes('23') && r.txt.includes('חלב') && r.bars >= 3 && !r.xss, 'כרטיס הסטטיסטיקה בבק אופיס: ' + JSON.stringify(r));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧾 קבלה מקישור + 📷 צילום ישיר + 🛍️ תמונות במצב קנייה', async () => {
  const { ctx, page, errors } = await newPage();
  const SHOTS = process.env.SHOTS;
  const r = await page.evaluate(async () => {
    const calls = [];
    sb = window.__stub({}); authUser = { id: 'tester', email: 't@example.com' };
    const RC = { store: 'אושר עד', branch: 'בני ברק', date: '2026-11-18', total: 11.8, items: [{ name: 'חלב 3%', brand: 'תנובה', qty: 2, price: 5.9, total: 11.8 }], check: { ok: true, passes: 1 } };
    // הקישור נפתח בשרת שלנו בארץ (/api/prices/receipt), והבינה המלאכותית רק קוראת את מה שהוא הביא
    const links = []; let linkReply = { kind: 'text', text: 'אושר עד\nחלב 3% | 2 | 11.80\nסה"כ 11.80', host: 'receipts.example.co.il' };
    const realFetch = window.fetch; window.fetch = (u, o) => { const m = String(u).match(/\/api\/prices\/receipt\?u=(.*)$/);
      if (!m) return realFetch(u, o); links.push(decodeURIComponent(m[1])); return Promise.resolve(new Response(JSON.stringify(linkReply), { status: 200, headers: { 'content-type': 'application/json' } })); };
    sb.functions.invoke = (n, o) => { calls.push(o.body); return Promise.resolve({ data: { receipt: JSON.parse(JSON.stringify(RC)) }, error: null }); };
    openUpload('receipt');
    const cam = document.querySelector('#upCam'), gal = document.querySelector('#upFiles');
    const res = { cap: cam && cam.getAttribute('capture'), camMulti: cam && cam.multiple, galMulti: gal && gal.multiple, link: !!document.querySelector('#upUrl') };
    document.querySelector('#upUrl').value = 'הקבלה שלך מאושר עד: https://receipts.example.co.il/r/abc123. תודה!';
    document.querySelector('#upUrlGo').click();
    for (let k = 0; k < 40 && !document.querySelector('#upOut .rctbl'); k++) await new Promise((r) => setTimeout(r, 100));
    res.url = links[0]; res.read = calls[0] && calls[0].vision; res.txt = calls[0] && calls[0].text;
    res.rows = document.querySelectorAll('#upOut .rctbl tr[data-ur]').length;
    // שומרים — בפעם הבאה מאותו אתר שם החנות מתמלא לבד (גם כשהקריאה טעתה בשם)
    document.querySelector('#urStore').value = 'אושר עד'; document.querySelector('#urPub').checked = false; document.querySelector('#urStock').checked = false;
    await confirmUpload(); res.closed = !document.querySelector('#v8Sheet.open');
    RC.store = 'אושר-עד בעמ'; openUpload('receipt'); document.querySelector('#upUrl').value = 'https://receipts.example.co.il/r/zzz'; document.querySelector('#upUrlGo').click();
    for (let k = 0; k < 40 && !document.querySelector('#upOut .rctbl'); k++) await new Promise((r) => setTimeout(r, 100));
    res.store2 = document.querySelector('#urStore') && document.querySelector('#urStore').value;
    // אתר קבלות מוכר (Pairzon / Weezmo): השרת מחזיר קבלה מסודרת — ישר למסך האישור, בלי קריאה של הבינה המלאכותית
    closeSheet(); calls.length = 0; links.length = 0; const textReply = linkReply;
    linkReply = { kind: 'receipt', host: 'osher.pairzon.com', receipt: { store: 'אושר עד', branch: 'בת הדר', date: '2026-11-17', total: 24, items: [{ name: 'אגוז קלוף במשקל', qty: 0.2, unit: 'ק״ג', price: 70, total: 14, barcode: '' }, { name: 'חלב 3%', qty: 2, price: 5, total: 10, barcode: '7290004131074' }], check: { ok: true, passes: 1, verified: true } } };
    openUpload('receipt'); document.querySelector('#upUrl').value = 'https://osher.pairzon.com/x.html?id=1&p=2'; document.querySelector('#upUrlGo').click();
    for (let k = 0; k < 40 && !document.querySelector('#upOut .rctbl'); k++) await new Promise((r) => setTimeout(r, 100));
    res.knownCalls = links.length + calls.length; res.knownRows = document.querySelectorAll('#upOut .rctbl tr[data-ur]').length; res.knownStore = (document.querySelector('#urStore') || {}).value;
    linkReply = textReply;
    // שיתוף הודעת SMS עם קישור לקבלה אל האפליקציה — נפתחת העלאת קבלה והקישור נקרא לבד
    closeSheet(); calls.length = 0; links.length = 0;
    paste20('תודה שקנית באושר עד! לצפייה בקבלה:\nhttps://receipts.example.co.il/r/xyz');
    for (let k = 0; k < 40 && !document.querySelector('#upOut .rctbl'); k++) await new Promise((r) => setTimeout(r, 100));
    res.shared = links[0]; res.sharedRows = document.querySelectorAll('#upOut .rctbl tr[data-ur]').length;
    // רשימה רגילה שיש בה גם קישור — עדיין נכנסת לרשימה
    closeSheet(); const before = curList().items.length; paste20('חלב\nלחם\nביצים\nמתכון: https://example.com/r');
    res.listAdded = curList().items.length - before;
    // 📷 צילום של קבלה עם QR: הקוד מפוענח בטלפון והקבלה נקראת מהקישור, בלי בינה מלאכותית
    closeSheet(); calls.length = 0; links.length = 0;
    linkReply = { kind: 'receipt', host: 'shop.pairzon.com', receipt: { store: 'רשת לדוגמה', branch: '', date: '2026-11-19', total: 10, items: [{ name: 'חלב 3%', qty: 2, price: 5, total: 10, barcode: '' }], check: { ok: true, passes: 1, verified: true } } };
    const Z = await loadZxing(); const QR = 'https://shop.pairzon.com/r.html?id=00000000-0000-4000-8000-000000000003&p=1';
    const bm = new Z.QRCodeWriter().encode(QR, Z.BarcodeFormat.QR_CODE, 240, 240, new Map());
    const qc = document.createElement('canvas'); qc.width = 300; qc.height = 700; const qx = qc.getContext('2d'); qx.fillStyle = '#fff'; qx.fillRect(0, 0, 300, 700); qx.fillStyle = '#000';
    for (let y = 0; y < bm.getHeight(); y++) for (let x = 0; x < bm.getWidth(); x++) if (bm.get(x, y)) qx.fillRect(30 + x, 430 + y, 1, 1);
    const blob = await new Promise((r) => qc.toBlob(r, 'image/png'));
    openUpload('receipt'); const cam2 = document.querySelector('#upCam'); const dt = new DataTransfer(); dt.items.add(new File([blob], 'receipt.png', { type: 'image/png' }));
    cam2.files = dt.files; cam2.dispatchEvent(new Event('change', { bubbles: true }));
    for (let k = 0; k < 60 && !document.querySelector('#upOut .rctbl'); k++) await new Promise((r) => setTimeout(r, 100));
    res.qrLink = links[0]; res.qrAi = calls.length; res.qrRows = document.querySelectorAll('#upOut .rctbl tr[data-ur]').length; res.qrImgs = upImgs.length;
    // 📱 אושר עד חוסם את השרת: באפליקציה הטלפון מביא את הנתונים, והשרת רק מסדר אותם (receipt/parse)
    closeSheet(); const posts = []; const API = 'https://shop.pairzon.com/v1.0/documents/00000000-0000-4000-8000-000000000004?p=1';
    window.YamApp = { appInfo: () => '{"receiptJson":true}', receiptJson: (u, id) => setTimeout(() => yamReceiptJson(id, u === API ? '{"items":[]}' : null), 20) };
    window.fetch = (u, o) => { u = String(u);
      if (/\/receipt\/parse$/.test(u)) { posts.push(JSON.parse(o.body)); return Promise.resolve(new Response(JSON.stringify(linkReply), { status: 200 })); }
      if (/\/receipt\?u=/.test(u)) return Promise.resolve(new Response(JSON.stringify({ error: 'חסום', api: API, kind: 'pairzon' }), { status: 502 }));
      return realFetch(u, o); };
    openUpload('receipt'); document.querySelector('#upUrl').value = 'https://shop.pairzon.com/r.html?id=00000000-0000-4000-8000-000000000004&p=1'; document.querySelector('#upUrlGo').click();
    for (let k = 0; k < 40 && !document.querySelector('#upOut .rctbl'); k++) await new Promise((r) => setTimeout(r, 100));
    res.nativeKind = posts[0] && posts[0].kind; res.nativeRows = document.querySelectorAll('#upOut .rctbl tr[data-ur]').length;
    delete window.YamApp;
    // השרת לא הצליח — מוצגת ההודעה שלו
    linkReply = null; window.fetch = (u, o) => /\/receipt\?u=/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ error: 'הקבלה לא נמצאה בקישור' }), { status: 404 })) : realFetch(u, o);
    closeSheet(); openUpload('receipt'); document.querySelector('#upUrl').value = 'https://receipts.example.co.il/r/gone'; document.querySelector('#upUrlGo').click();
    for (let k = 0; k < 20 && !/לא נמצאה/.test(document.querySelector('#upUrlSt').textContent); k++) await new Promise((r) => setTimeout(r, 100));
    res.errMsg = document.querySelector('#upUrlSt').textContent; window.fetch = realFetch;
    return res;
  });
  assert(r.cap === 'environment' && !r.camMulti && r.galMulti && r.link, 'כפתורים: ' + JSON.stringify(r));
  assert(r.url === 'https://receipts.example.co.il/r/abc123', 'הקישור: ' + r.url);
  assert(r.read === 'receipt' && /חלב/.test(r.txt || '') && r.rows === 1, 'קריאה מהקישור: ' + JSON.stringify(r));
  assert(r.shared === 'https://receipts.example.co.il/r/xyz' && r.sharedRows === 1, 'שיתוף מה-SMS: ' + JSON.stringify(r));
  assert(r.closed && r.store2 === 'אושר עד', 'שם החנות לפי האתר: ' + JSON.stringify(r));
  assert(r.knownCalls === 1 && r.knownRows === 2 && r.knownStore === 'אושר עד', 'קבלה מאתר מוכר: ' + JSON.stringify(r));
  assert(r.listAdded === 3, 'רשימה עם קישור: ' + r.listAdded);
  assert(/הקבלה לא נמצאה/.test(r.errMsg || ''), 'הודעת שגיאה מהשרת: ' + r.errMsg);
  assert(r.nativeKind === 'pairzon' && r.nativeRows === 1, 'אושר עד מהטלפון: ' + JSON.stringify(r));
  assert(r.qrLink === 'https://shop.pairzon.com/r.html?id=00000000-0000-4000-8000-000000000003&p=1' && r.qrAi === 0 && r.qrRows === 1 && r.qrImgs === 0, 'QR בצילום הקבלה: ' + JSON.stringify(r));
  if (SHOTS) { await page.evaluate(() => { document.querySelector('#v8SheetBody').scrollTop = 0; }); await page.screenshot({ path: SHOTS + '/2-קבלה-נקראה-מהקישור.png' }); }
  if (SHOTS) { await page.evaluate(() => { closeSheet(); openUpload('receipt'); document.querySelector('#upUrl').value = 'https://receipts.example.co.il/r/abc123'; }); await page.waitForTimeout(300); await page.screenshot({ path: SHOTS + '/1-העלאת-קבלה-צילום-וקישור.png' }); }
  // מצב קנייה: תמונה ליד המוצר, לחיצה עליה מגדילה ולא מסמנת כנקנה
  const s = await page.evaluate(async () => {
    closeSheet();
    const c = document.createElement('canvas'); c.width = c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#2a9d8f'; x.fillRect(0, 0, 80, 80); x.fillStyle = '#fff'; x.fillRect(20, 10, 40, 60);
    const l = curList(); l.items = [{ id: 'm1', n: 'חלב', q: '2', c: 'מוצרי חלב', e: '🥛', done: false, ts: Date.now(), img: c.toDataURL('image/jpeg', 0.9) }, { id: 'b1', n: 'לחם', q: '', c: 'לחמים', e: '🍞', done: false, ts: Date.now() }];
    save(); render(); openShop26();
    const th = document.querySelector('#shop26 [data-s26img="m1"]');
    const vis = th && getComputedStyle(th).display !== 'none' && th.getBoundingClientRect().width > 30;
    th.click(); await new Promise((r) => setTimeout(r, 200));
    return { vis, zoom: !!document.querySelector('#zv:not([hidden])'), done: curList().items[0].done, emoji: !document.querySelector('#shop26 [data-s26="b1"] [data-s26img]') };
  });
  assert(s.vis && s.zoom && !s.done && s.emoji, 'מצב קנייה: ' + JSON.stringify(s));
  if (SHOTS) { await page.screenshot({ path: SHOTS + '/4-מצב-קנייה-תמונה-מוגדלת.png' }); await page.evaluate(() => document.querySelector('#zv [data-zv="x"]').click()); await page.waitForTimeout(200); await page.screenshot({ path: SHOTS + '/3-מצב-קנייה-עם-תמונות.png' }); }
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🧾 אחרי סריקת קבלה: איפה היה יותר זול — ליד החנות שקנית (לפי הסניף) וליד הבית, בלי לבזבז חיפושים של אורח', async () => {
  const asked = [];
  const S = [{ store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'בני ברק', address: 'השומר 4', city: 'בני ברק', lat: 32.09, lng: 34.83 },
    { store: '2:2', chain: 'OSHER_AD', chain_name: 'אושר עד', name: 'בני ברק', address: 'ירושלים 50', city: 'בני ברק', lat: 32.08, lng: 34.84 }];
  const PR = { '1:1': { 'חלב': 6.2, 'ביצים': 13.9 }, '2:2': { 'חלב': 5.5, 'ביצים': 12.9 } };
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + u.searchParams.toString());
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (p === '/stores') return json([S[0]]);
    const items = u.searchParams.get('items').split('|').map((x) => { const m = x.match(/^(.*)\*(\d+)$/); return m ? { q: m[1], qty: +m[2] } : { q: x, qty: 1 }; });
    return json({ items, missing: [], stores: S.map((s) => { const lines = items.map((it) => { const k = Object.keys(PR[s.store]).find((n) => it.q.includes(n)); const v = k && PR[s.store][k];
      return v ? { q: it.q, qty: it.qty, found: true, code: '1', name: k, price: v, cost: v * it.qty, regular: v * it.qty } : { q: it.q, qty: it.qty, found: false }; });
      return Object.assign({}, s, { km: 0.5, found: lines.filter((l) => l.found).length, total: 0, regular: 0, lines }); }) }); };
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); state.history = []; state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); });
  const R = { store: 'רמי לוי', branch: 'בני ברק', total: 28.3, items: [{ name: 'חלב תנובה', qty: 2, price: 6.9, total: 13.8, barcode: '7290000000001' }, { name: 'ביצים L', qty: 1, price: 14.5, total: 14.5 }] };
  await page.evaluate((r) => { r.date = dayKey(new Date()); openUpload('receipt'); upMode = 'receipt'; upResult = { receipt: r }; showUploadReview(); document.querySelector('#urPub').checked = false; document.querySelector('#upConfirm').click(); }, R);
  await page.waitForSelector('#basketOverlay.open .rcxbest', { timeout: 5000 });
  const t = await page.locator('#rcxRes').innerText();
  assert(/אושר עד/.test(t) && /חוסכים/.test(t), 'ההצעה הזולה: ' + t);
  assert(asked.some((q) => q.startsWith('/stores') && /q=/.test(q)) && asked.some((q) => q.startsWith('/compare') && /lat=/.test(q)), 'חיפוש הסניף שקנית בו: ' + asked.join(' , '));
  assert(asked.some((q) => q.startsWith('/compare') && /stores=/.test(q)), 'ברקוד שלא נמצא — חיפוש חוזר לפי השם: ' + asked.join(' , '));
  assert(await page.evaluate(() => state.history[0].branch === 'בני ברק'), 'הסניף לא נשמר בקנייה');
  asked.length = 0; await page.click('[data-rcx="home"]'); await page.waitForTimeout(400);
  assert(asked.some((q) => q.startsWith('/compare') && new URLSearchParams(q.split('?')[1]).get('city') === 'בני ברק'), 'ליד הבית: ' + asked.join(' , '));
  await page.click('#btnCloseBasket');
  await page.evaluate(() => openMe('purchases')); await page.waitForSelector('#meBody [data-purcheap]');
  // אורח: לא נפתח לבד (כדי לא לבזבז את 3 החיפושים לניסיון)
  await page.evaluate(() => { document.querySelectorAll('.overlay.open').forEach((o) => o.classList.remove('open')); authUser = null; });
  await page.evaluate((r) => { r.date = dayKey(new Date()); openUpload('receipt'); upMode = 'receipt'; upResult = { receipt: r }; showUploadReview(); document.querySelector('#urPub').checked = false; document.querySelector('#upConfirm').click(); }, R);
  await page.waitForTimeout(1200);
  assert(!(await page.locator('#basketOverlay.open').count()), 'אצל אורח ההשוואה לא אמורה להיפתח לבד');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('☑️ בחירה מרובה ברשימה: בחר הכל, מכאן עד כאן, סימון, מחיקה והעברה/העתקה לרשימה אחרת', async () => {
  for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 820 }]) {
    const { ctx, page, errors } = await newPage({ viewport: vp });
    await page.evaluate(() => { document.querySelectorAll('#v8Sheet.open').forEach((x) => x.classList.remove('open')); ['חלב', 'לחם', 'ביצים', 'גבינה', 'עגבניות', 'מלפפונים'].forEach((n) => addItem(n, ''));
      state.lists.push({ id: 'L2', name: 'לשבת', items: [{ id: 'z1', n: 'חלב', q: '', c: 'מוצרי חלב', e: '🥛', done: false, ts: 1 }], created: 1 }); render(); });
    await page.click('[data-s88go]');
    await page.click('[data-s88="range"]'); await page.locator('#paneList .s88row').nth(1).click(); await page.locator('#paneList .s88row').nth(3).click();
    assert((await page.evaluate(() => sel88.state.ids.size)) === 3, 'טווח לא בחר 3');
    await page.locator('#paneList .s88row').nth(5).click({ modifiers: ['Shift'] });
    assert((await page.evaluate(() => sel88.state.ids.size)) === 5, 'Shift+לחיצה לא הוסיפה טווח');
    await page.click('[data-s88="check"]');
    assert((await page.evaluate(() => curList().items.filter((i) => i.done).length)) === 5, 'לא סומנו כנקנו');
    await page.click('[data-s88="all"]'); assert((await page.evaluate(() => sel88.state.ids.size)) === 6, 'בחר הכל');
    await page.click('[data-s88="open"]'); assert((await page.evaluate(() => sel88.state.ids.size)) === 1, 'רק מה שלא נקנה');
    await page.click('[data-s88="copy"]'); await page.click('[data-s88to="L2"]');
    let r = await page.evaluate(() => ({ cur: curList().items.length, l2: state.lists.find((l) => l.id === 'L2').items.map((i) => i.n) }));
    assert(r.cur === 6 && r.l2.join() === 'חלב', 'העתקה (חלב כבר שם — לא משכפלים): ' + JSON.stringify(r));
    await page.click('[data-s88go]'); await page.click('[data-s88="bought"]'); await page.click('[data-s88="move"]'); await page.click('[data-s88to="L2"]');
    r = await page.evaluate(() => ({ cur: curList().items.map((i) => i.n), l2: state.lists.find((l) => l.id === 'L2').items.map((i) => i.n), tomb: Object.keys(state.tomb.items).length }));
    assert(r.cur.join() === 'חלב' && r.l2.length === 6 && r.tomb >= 5, 'העברה: ' + JSON.stringify(r));
    await page.click('[data-s88go]'); await page.click('[data-s88="all"]'); await page.click('[data-s88="del"]');
    await page.waitForTimeout(200); await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && /^(אישור|כן|מחיקה|OK)/.test(x.textContent.trim()) && !x.closest('.sel88bar')); b && b.click(); });
    await page.waitForTimeout(200);
    assert((await page.evaluate(() => curList().items.length)) === 0, 'מחיקה של הנבחרים');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('⚙️ הגדרות עוברות עם החשבון בין מכשירים (תצוגת צ\'אטים, מצב כהה) + 👥 חשבון משותף מהשרת + 🔗 קישור הזמנה כשהאתר פתוח', async () => {
  // "השרת": שורת profiles אחת שמשותפת לשני המכשירים
  let srv = null;
  const mock = (srvIn, rooms) => {
    window.__srv = srvIn; window.__rooms = rooms || [];
    const base = __stub({ 'rpc:room_access': rooms && rooms.length ? { role: 'secondary', perms: {}, owner_name: 'דוד' } : null, 'rpc:room_get': {} });
    const from = base.from;
    base.from = (n) => {
      if (n !== 'profiles') return from(n);
      const q = { _upd: null, select() { return q; }, eq() { return q; }, update(o) { q._upd = o; return q; },
        maybeSingle() { return Promise.resolve({ data: { settings: window.__srv }, error: null }); },
        then(res, rej) { if (q._upd && q._upd.settings) window.__srv = q._upd.settings; return Promise.resolve({ data: null, error: null }).then(res, rej); } };
      return q;
    };
    const rpc = base.rpc; base.rpc = (n, a) => n === 'my_rooms' ? Promise.resolve({ data: window.__rooms, error: null }) : rpc(n, a);
    sb = base; authUser = { id: 'u1', email: 'a@b.c' };
  };
  // מכשיר א' (האפליקציה): מפעילים תצוגת צ'אטים ומצב כהה
  {
    const { ctx, page, errors } = await newPage();
    await page.evaluate(mock, null);
    await page.evaluate(() => __setSync.pull(true)); await page.waitForTimeout(300);
    await page.evaluate(() => { document.querySelector('#miChats').click(); document.querySelector('#btnDark').click(); });
    await page.waitForTimeout(1800);
    srv = await page.evaluate(() => window.__srv);
    assert(srv && srv.v && srv.v.s.chatHome === true && srv.v.s.dark === true && srv.ts > 0, 'ההגדרות לא נשמרו בחשבון: ' + JSON.stringify(srv));
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
  // מכשיר ב' (האתר): בכניסה מקבלים את אותן הגדרות; שינוי כאן חוזר לחשבון
  {
    const { ctx, page, errors } = await newPage();
    await page.evaluate(mock, srv);
    await page.evaluate(() => __setSync.pull(true)); await page.waitForTimeout(400);
    const st = await page.evaluate(() => ({ chat: !!state.chatHome, dark: document.body.classList.contains('dark'), cls: document.body.classList.contains('chathome') }));
    assert(st.chat && st.dark && st.cls, 'ההגדרות לא הגיעו למכשיר השני: ' + JSON.stringify(st));
    await page.evaluate(() => document.querySelector('#miChats').click()); await page.waitForTimeout(1800);
    const s2 = await page.evaluate(() => window.__srv);
    assert(s2.v.s.chatHome === false && s2.ts > srv.ts, 'כיבוי במכשיר השני לא נשמר: ' + JSON.stringify(s2));
    // שינוי מאוחר יותר במכשיר אחר גובר כשחוזרים לאפליקציה
    await page.evaluate(() => { window.__srv = { v: Object.assign({}, window.__srv.v, { s: Object.assign({}, window.__srv.v.s, { dark: false }) }), ts: Date.now() + 5000 }; });
    await page.evaluate(() => __setSync.pull(true)); await page.waitForTimeout(300);
    assert(await page.evaluate(() => !state.dark && !document.body.classList.contains('dark')), 'שינוי ממכשיר אחר לא הגיע');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
  // 👥 הצטרפה כמשתמשת משנית בדפדפן — באפליקציה (מכשיר בלי state.follow) מתחברת לבד לחשבון המשותף
  {
    const { ctx, page, errors } = await newPage();
    await page.evaluate(`(${mock})(null, [{ code: 'YAMOWN1', owner: 'u1', role: 'owner' }, { code: 'ALIAS1234', owner: 'u0', role: 'secondary' }])`);
    await page.evaluate(() => { state.follow = null; });
    await page.evaluate(async () => { await startCloud(); }); await page.waitForTimeout(300);
    const f = await page.evaluate(() => ({ follow: state.follow, badge: (document.querySelector('#secBadge15') || {}).hidden }));
    assert(f.follow === 'ALIAS1234' && f.badge === false, 'לא התחבר לחשבון המשותף מהשרת: ' + JSON.stringify(f));
    // קישור הזמנה שנפתח כשהדף כבר פתוח (באפליקציה 2.0 רק ה-# משתנה)
    await page.evaluate(() => { window.__inv = null; const r = sb.rpc; sb.rpc = (n, a) => { if (n === 'room_invite_info') window.__inv = a.p_token; return n === 'room_invite_info' ? Promise.resolve({ data: { valid: true, owner: 'דוד' }, error: null }) : r(n, a); }; closeSheet(); location.hash = '#join-' + 'a'.repeat(32); });
    await page.waitForTimeout(500);
    const j = await page.evaluate(() => ({ tok: window.__inv, hash: location.hash, sheet: !!document.querySelector('#jnGo') }));
    assert(j.tok === 'a'.repeat(32) && !j.hash && j.sheet, 'קישור ההזמנה לא נקלט בלי טעינה מחדש: ' + JSON.stringify(j));
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('👁️ חשבון משותף: בעל החשבון בוחר מה השותף רואה (רשימות וחלקים) + שותף מוגבל לא רואה את מה שלא שותף', async () => {
  const mock = (st) => {
    window.__calls = [];
    const base = __stub({ 'rpc:merge_status': st, 'rpc:merge_share_set': { ok: true, share: { lists: ['L1'], view: { history: true, home: true, recipes: true, errands: false, budget: true } } }, 'rpc:room_get': { lists: [] }, 'rpc:merge_partner_put': true });
    const rpc = base.rpc; base.rpc = (n, a) => { window.__calls.push([n, a]); return rpc(n, a); };
    sb = base; authUser = { id: 'u1', email: 'a@b.c' };
  };
  // בעל החשבון
  {
    const { ctx, page, errors } = await newPage();
    await page.evaluate(() => { state.lists = [{ id: 'L1', name: 'קניות שבועיות', items: [{ id: 'a', n: 'חלב' }] }, { id: 'L2', name: 'מתנות', items: [] }]; });
    await page.evaluate(mock, { guest: null, partners: [{ user_id: 'p1', name: 'שרה', since: new Date().toISOString(), share: null }], pending: null });
    await page.evaluate(() => openMerge20()); await page.waitForTimeout(300);
    assert(await page.locator('[data-sh21="p1"]').isVisible(), 'אין כפתור "מה רואה" ליד השותף');
    assert(/רואה ועורך הכל/.test(await page.locator('.sh21s').first().textContent()), 'לא מוצג מה השותף רואה');
    await page.click('[data-sh21="p1"]'); await page.waitForTimeout(200);
    await page.check('input[name="sh21m"][value="pick"]');
    await page.check('[data-sl="L1"]'); await page.uncheck('[data-sv="errands"]');
    await page.click('#sh21Save'); await page.waitForTimeout(400);
    const c = await page.evaluate(() => window.__calls.find((x) => x[0] === 'merge_share_set'));
    assert(c && c[1].p_user === 'p1' && JSON.stringify(c[1].p_share.lists) === '["L1"]' && c[1].p_share.view.errands === false && c[1].p_share.view.history === true, 'הבחירה לא נשלחה לשרת: ' + JSON.stringify(c));
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
  // שותף מוגבל: תזכורות וסידורים לא שותפו — לא רואים אותם, והשמירה עוברת דרך השרת
  {
    const { ctx, page, errors } = await newPage();
    await page.evaluate(mock, { guest: { code: 'SABC', host_name: 'דוד', since: new Date().toISOString(), share: { lists: ['L1'], view: { errands: false } } }, partners: [], pending: null });
    await page.evaluate(() => { roomAcc15 = { role: 'partner', share: { lists: ['L1'], view: { errands: false } }, perms: { view: { errands: false, lists: true } }, owner_name: 'דוד' }; state.follow = 'SABC'; state.merge = { code: 'SABC', host: 'דוד' }; applyPermsUi15(); });
    assert(await page.evaluate(() => document.body.classList.contains('noerr21') && !canSee15('errands') && canSee15('history')), 'החלקים שלא שותפו לא הוסתרו');
    await page.evaluate(() => { closeSheet(); openErrands(); }); await page.waitForTimeout(200);
    assert(!(await page.evaluate(() => document.querySelector('#v8Sheet').classList.contains('open'))), 'תזכורות נפתחו למרות שלא שותפו');
    await page.evaluate(() => { cloudOn = true; state.room = 'SABC'; pushCloud(); }); await page.waitForTimeout(1100);
    assert(await page.evaluate(() => window.__calls.some((x) => x[0] === 'merge_partner_put' && x[1].p_code === 'SABC') && !window.__calls.some((x) => x[0] === 'room_put')), 'שותף מוגבל לא שומר דרך merge_partner_put');
    await page.evaluate(() => openMerge20()); await page.waitForTimeout(300);
    assert(/מה משותף איתך/.test(await page.locator('#v8SheetBody').textContent()), 'השותף לא רואה מה שותף איתו');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('🛟 מקום מלא במכשיר: הפרופיל והחנויות שלי לא מתאפסים ברענון', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { state.user = { id: 'u1', name: 'בודק', email: '' }; save(); });
  // מעכשיו השמירה הגדולה נכשלת כאילו המקום בדפדפן מלא
  await page.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === 'yamh_app_v1') { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } return o.call(this, k, v); }; });
  await page.evaluate(() => { const me = meData(); me.city = 'בני ברק'; Object.assign(prof28(), { adults: 2, kids: 1, where: { super: 'רמי לוי' } }); meSave(); state.srvPicks = [{ store: 's1', chain: 'c', chain_name: 'רמי לוי' }]; save(); });
  await page.reload(); await page.waitForTimeout(1500);
  const r = await page.evaluate(() => { save(); return 0; }).then(() => page.evaluate(() => ({ city: meData().city, ppl: people28(prof28()), picks: (state.srvPicks || []).length, lite: !!(state.meLite && state.meLite.profile) })));
  assert(r.city === 'בני ברק' && r.ppl === 3 && r.picks === 1 && r.lite, 'הפרופיל או החנויות התאפסו: ' + JSON.stringify(r));
  // יציאה מהחשבון מוחקת גם את העותק הקטן
  await page.evaluate(() => safeSignOut()); assert(await page.evaluate(() => !localStorage.getItem('yam_me_keep_v1')), 'העותק נשאר אחרי יציאה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('✅ ממתין לאישור: רואים בדיוק מה ממתין (כל הסוגים), ולחיצה קופצת ישר לפריט', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1280, height: 900 } });
  const P = 'aaaaaaaa-1111-2222-3333-444444444444', R = 'bbbbbbbb-1111-2222-3333-444444444444', B = 'cccccccc-1111-2222-3333-444444444444';
  const D = {
    'rpc:staff_pending_items': [
      { kind: 'price', ref: P, title: 'חלב 3% — 6.90 ₪', detail: 'שופרסל · רמות', who: 'משה', created_at: '2026-11-17T09:00:00Z', pending: true },
      { kind: 'review', ref: R, title: '⭐⭐⭐⭐⭐ שרה', detail: 'אתר מצוין', who: 'שרה', created_at: '2026-11-17T08:00:00Z', pending: true },
      { kind: 'bizreq', ref: B, title: 'בקשת הצטרפות: מכולת דוד', detail: 'דוד · 050', who: 'דוד', created_at: '2026-11-17T07:00:00Z', pending: true }],
    prices: [{ id: P, product: 'חלב 3%', chain: 'שופרסל', branch: 'רמות', price: 6.9, currency: 'ILS', confirms: 0, wrong: 0, status: 'pending', created_at: '2026-11-17T09:00:00Z' }],
    site_reviews: [{ id: R, stars: 5, body: 'אתר מצוין', status: 'pending', created_at: '2026-11-17T08:00:00Z' }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('pending'); }, D);
  await page.waitForTimeout(600);
  const bo = await page.$eval('#boMain', (e) => e.textContent);
  assert(bo.includes('חלב 3%') && bo.includes('מכולת דוד') && bo.includes('בקשת הצטרפות של עסק') && /ממתין לאישור \(3\)/.test(bo), 'לא רואים את כל מה שממתין: ' + bo.slice(0, 300));
  // בקשת הצטרפות אין לה אישור/דחייה כאן — יש "✔ קראתי" שמעלים אותה
  assert(await page.$('#boMain [data-pseen^="bizreq:"]'), 'אין "קראתי" לבקשת הצטרפות');
  await page.click('#boMain [data-pseen^="bizreq:"]'); await page.waitForTimeout(300);
  assert(!(await page.$eval('#boMain', (e) => e.textContent)).includes('מכולת דוד'), '"קראתי" לא העלים את הפריט');
  await page.click('#boMain [data-pjump*="price"]'); await page.waitForTimeout(900);
  const j = await page.evaluate(() => { const e = document.querySelector('#boMain .bojump'); return { cur: (document.querySelector('#boNav button.on') || {dataset:{}}).dataset.s, id: e && e.dataset.id }; });
  assert(j.cur === 'prices' && j.id === P, 'לחיצה על המחיר לא קפצה אליו: ' + JSON.stringify(j));
  await page.click('#boNav [data-s="dash"]'); await page.waitForTimeout(700);
  const dash = await page.$eval('#pdDash', (e) => e.textContent).catch(() => '');
  assert(dash.includes('ממתין לאישור (3)') && dash.includes('חלב 3%') && dash.includes('שרה'), 'בסקירה לא רואים מה ממתין: ' + dash.slice(0, 200));
  await page.click('#pdDash [data-pjump*="review"]'); await page.waitForTimeout(900);
  const r = await page.evaluate(() => { const e = document.querySelector('#boMain .bojump'); return { cur: (document.querySelector('#boNav button.on') || {dataset:{}}).dataset.s, id: e && e.dataset.id }; });
  assert(r.cur === 'reviews' && r.id === R, 'מהסקירה לא קפץ לחוות הדעת: ' + JSON.stringify(r));
  // קישור מהתוסף לכרום: #admin-prices&item=price:<id> פותח את הבק אופיס ישר על הפריט
  await page.evaluate((P) => { history.replaceState(null, '', '#admin-prices&item=price:' + P); openBO('prices'); }, P); await page.waitForTimeout(1200);
  const x = await page.evaluate(() => { const e = document.querySelector('#boMain .bojump'); return { cur: (document.querySelector('#boNav button.on') || {dataset:{}}).dataset.s, id: e && e.dataset.id }; });
  assert(x.cur === 'prices' && x.id === P, 'קישור מהתוסף לא קפץ לפריט: ' + JSON.stringify(x));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📈 גרף מחיר למוצר: "היה זול יותר בשבוע שעבר?" (/history)', async () => {
  const asked = [];
  const days = Array.from({ length: 14 }, (_, i) => ({ day: '2026-11-' + String(5 + i).padStart(2, '0'), n: 40, min: i < 9 ? 7.9 : 6.9, median: 8.5, max: 9.9, min_chain: i < 9 ? 'שופרסל' : 'רמי לוי' }));
  days[3] = { day: '2026-11-08', n: 0 }; // יום בלי נתונים — חור בקו, לא אפס
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + u.searchParams.toString());
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (p === '/history') return json({ code: '7290004131074', name: 'חלב תנובה 3% 1 ליטר', days });
    if (p === '/products') return json([{ code: '7290004131074', name: 'חלב תנובה 3% 1 ליטר', manufacturer: 'תנובה', stores: 40, chains: 5, min: 6.9, median: 8.5, max: 9.9 }]);
    return json([]); };
  const { ctx, page, errors } = await newPage({ priceApi });
  await page.evaluate(() => { authUser = { id: 'me', email: 'x@y.z' }; applyConfig('collector', { public: true }); curList().items = []; addItem('חלב', '');
    const it = curList().items[0]; Object.assign(it, { bc: '7290004131074', bn: 'חלב תנובה 3% 1 ליטר', bq: it.n }); save(); render(); pkOpen53(it.id); });
  await page.waitForSelector('#v8SheetBody [data-pkhist]'); await page.click('#v8SheetBody [data-pkhist]');
  await page.waitForSelector('#v8SheetBody svg.ph70');
  assert(asked.some((q) => q.startsWith('/history') && /code=7290004131074/.test(q)), 'לא ביקשנו היסטוריה: ' + asked.join(' , '));
  const t = await page.locator('#v8SheetBody').innerText();
  assert(/הוזל/.test(t) && /לפני שבוע/.test(t), 'אין סיכום "הוזל מלפני שבוע": ' + t);
  assert(await page.locator('#v8SheetBody svg.ph70 path.ph70lo').getAttribute('d').then((d) => (d.match(/M/g) || []).length === 2), 'יום בלי נתונים צריך להיות חור בקו');
  const box = await page.locator('#v8SheetBody svg.ph70').boundingBox();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  assert(await page.locator('#v8SheetBody .ph70tip').isVisible(), 'אין תווית בריחוף על הגרף');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📡 סנכרון בלי אינטרנט: אפליקציה אופליין ↔ אתר (קוד, QR בכמה חלקים, בלוטות׳, תקלות)', async () => {
  const OFFUA = 'Mozilla/5.0 (Linux; Android 11; Qin3Ultra) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2 YamShoppingOffline/1.0';
  // גשר בלוטות' מדומה: מה שנשלח נאסף ב-__out, והבדיקה מעבירה אותו לטלפון השני
  const BT = () => { window.__bt = []; window.__out = []; const off = /Offline/.test(navigator.userAgent); window.YamApp = { appInfo: () => JSON.stringify(off ? { offline: true, offApp: true, ver: '1.0', model: 'Qin3Ultra', android: '11' } : { ver: '2.2', model: 'Galaxy' }), btState: () => '{"has":true,"on":true}',
    btListen: (c, v) => window.__bt.push(['listen', c, v]), btJoin: (c) => window.__bt.push(['join', c]), btConnect: (a, c) => window.__bt.push(['connect', a, c]), btSend: (t) => { window.__out.push(t); return true; }, btStop: () => window.__bt.push(['stop']), shareText: (t) => window.__bt.push(['sms', t]) }; };
  const A = await newPage({ userAgent: OFFUA, init: BT });
  const B = await newPage({ init: BT });
  const pump = async () => { for (const [x, y] of [[A, B], [B, A]]) { const m = await x.page.evaluate(() => window.__out.splice(0)); for (const d of m) await y.page.evaluate((d) => offBt({ t: 'msg', data: d }), d); } };
  const names = (pg) => pg.page.evaluate(() => state.lists.flatMap((l) => l.items.map((i) => i.n)).sort().join(','));
  // האפליקציה האופליין: בלי ענן, בלי מחירים, עם פס סנכרון
  assert(await A.page.evaluate(() => OFF_APP && document.documentElement.classList.contains('offapp') && sb === null && isOffline()), 'מצב אופליין לא הופעל');
  assert(!(await A.page.locator('.tab[data-t="prices"]').isVisible()), 'לשונית המחירים מופיעה באופליין');
  // מה שכולו אינטרנט לא מופיע באופליין: חנויות/מבצעים/"מוצר אחד"/ביגוד, PRO וצבעי לוגו, התראות וירידות מחיר, מוניטין, נעילה וסיור
  assert(await A.page.evaluate(() => { setTab('stores'); const t = tab; setTab('list'); return t === 'list'; }), 'לשונית החנויות נפתחת באופליין');
  assert(await A.page.evaluate(() => { const hid = (s) => { const e = document.querySelector(s); return !e || getComputedStyle(e).display === 'none'; };
    return ['.r2tile[data-r2tile="2"]', '#r2s2', '.r2tc', '.pro2tag', '#miTour', '#miLock51', 'details.mgrp[data-g="acct"]', '#miSal26', '#btnMic', '#miVoice45'].every(hid); }), 'נשאר באופליין משהו שדורש אינטרנט');
  // 🖨️ 1.6: הדפסה באופליין עוברת להדפסה של אנדרואיד (YamApp.printHtml) ולא פותחת חלון שמחליף את האפליקציה
  assert(await A.page.evaluate(() => { let got = null; YamApp.printHtml = (t, h) => { got = [t, h]; }; printList(); return got && /<table|הרשימה ריקה/.test(got[1]); }), 'ההדפסה באופליין לא עברה לאנדרואיד');
  assert(await A.page.locator('.offpill').isVisible(), 'אין פס סנכרון באופליין');
  // 📴 אין פרסומת בצד באופליין (גם לא "המבצע שלכם כאן"), ובאתר הרגיל היא נשארת
  assert(await A.page.evaluate(() => { setTab('list'); renderSideAd(); const s = document.querySelector('#ybSide'); return !s || (s.hidden && !s.textContent); }), 'יש פרסומת בצד באופליין');
  assert(await B.page.evaluate(() => { applyConfig('ads', { audience: 'all', house: true }); setTab('list'); renderSideAd(); return document.querySelector('#ybSide').textContent.includes('המבצע שלכם כאן'); }), 'הפרסומת בצד נעלמה גם מהאתר');
  await A.page.evaluate(() => { addItem('חלב', ''); addItem('לחם', ''); });
  await B.page.evaluate(() => { addItem('ביצים', ''); });
  // ✉️ קוד: אופליין → אתר
  const codeA = await A.page.evaluate(() => offPack());
  assert(/^YAM1[zj][A-Za-z0-9_-]+$/.test(codeA), 'קוד לא תקין: ' + codeA.slice(0, 20));
  const r1 = await B.page.evaluate((c) => offMerge('📡 הקוד:\n' + c + '\n', 'code'), codeA);
  assert(r1 && r1.add === 2 && r1.off, 'מיזוג באתר: ' + JSON.stringify(r1));
  assert((await names(B)).includes('חלב') && (await names(B)).includes('ביצים'), 'חסר מוצר באתר: ' + (await names(B)));
  // 🔳 QR בכמה חלקים: אתר → אופליין (רשימה ארוכה), כולל חלק שנקלט פעמיים ובסדר הפוך
  await B.page.evaluate(() => { for (let i = 0; i < 150; i++) addItem('מוצר בדיקה ארוך מאוד מספר ' + i, ''); });
  const parts = await B.page.evaluate(async () => { const c = (await offPack()).slice(4), n = Math.ceil(c.length / 800); return Array.from({ length: n }, (_, i) => 'Y1:t3st:' + (i + 1) + ':' + n + ':' + c.slice(i * 800, (i + 1) * 800)); });
  assert(parts.length > 1, 'ציפיתי לכמה חלקים');
  const seq = [parts[1], parts[1], ...parts.slice(2).reverse(), parts[0]];
  const res = await A.page.evaluate((s) => s.map((x) => offQrTake(x)), seq);
  assert(res[res.length - 1] === 'done' && res.slice(0, -1).every((x) => x === 'more'), 'רצף QR: ' + res.join(','));
  await A.page.waitForTimeout(500);
  const na = await names(A);
  assert(na.includes('ביצים') && na.includes('מוצר בדיקה ארוך מאוד מספר 149'), 'האופליין לא קיבל הכל');
  assert(await A.page.locator('#v8SheetBody .offok').isVisible(), 'אין הודעת "סונכרן" אחרי סריקה');
  // הקוד המוצג נקרא באמת: מפענחים את ה-QR שעל המסך
  await A.page.evaluate(() => offSyncOpen('qr'));
  await A.page.waitForSelector('#offQr svg');
  const dec = await A.page.evaluate(async () => { const Z = await loadZxing(); const svg = document.querySelector('#offQr svg'); const w = +svg.getAttribute('viewBox').split(' ')[2] * 4; const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.outerHTML.replace('<svg ', '<svg width="' + w + '" height="' + w + '" '));
    await img.decode(); const c = document.createElement('canvas'); c.width = c.height = w; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, w, w);
    const bm = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c))); return new Z.QRCodeReader().decode(bm).getText(); });
  assert(/^Y1:[a-z0-9]{4}:\d+:\d+:|^YAM1/.test(dec), 'ה-QR לא נקרא: ' + dec.slice(0, 30));
  // 🔵 בלוטות' חי עם קוד של 4 ספרות: יוצרים קוד באופליין, מקלידים באתר, ואז כל שינוי עובר מיד לשני הכיוונים
  await A.page.evaluate(() => offSyncOpen('bt'));
  await A.page.click('#offBtNew');
  const code = await A.page.evaluate(() => (window.__bt.find((x) => x[0] === 'listen') || [])[1]);
  assert(/^\d{4}$/.test(code) && (await A.page.locator('#offBtSt .offbig').innerText()).trim() === code, 'הקוד לא מוצג: ' + code);
  await B.page.evaluate(() => offSyncOpen('bt'));
  await B.page.click('#offBtType'); await B.page.fill('#offBtCode', code); await B.page.click('#offBtGo');
  assert(await B.page.evaluate((c) => window.__bt.some((x) => x[0] === 'join' && x[1] === c), code), 'האתר לא חיפש עם הקוד');
  await A.page.evaluate(() => offBt({ t: 'state', s: 'live', name: 'Galaxy', addr: '11:22' }));
  await B.page.evaluate(() => offBt({ t: 'state', s: 'live', name: 'Qin', addr: 'AA:BB' }));
  await A.page.waitForTimeout(300); await pump(); await A.page.waitForTimeout(400);
  assert(await A.page.locator('.offpill').innerText().then((t) => /סנכרון חי/.test(t)), 'הפס לא מראה סנכרון חי');
  await A.page.evaluate(() => { const i = state.lists.flatMap((l) => l.items).find((x) => x.n === 'חלב'); i.done = true; i.ts = Date.now() + 1000; save(); addItem('גבינה', ''); });
  await A.page.waitForTimeout(1500); await pump(); await B.page.waitForTimeout(400);
  assert(await B.page.evaluate(() => { const it = state.lists.flatMap((l) => l.items); return it.find((x) => x.n === 'חלב').done && it.some((x) => x.n === 'גבינה'); }), 'שינוי באופליין לא עבר בסנכרון החי');
  await B.page.evaluate(() => addItem('אורז', '')); await B.page.waitForTimeout(1500); await pump(); await A.page.waitForTimeout(400);
  assert((await names(A)).includes('אורז'), 'שינוי באתר לא עבר לאופליין');
  await A.page.waitForTimeout(1500); await pump();
  assert(await A.page.evaluate(() => window.__out.length === 0) && await B.page.evaluate(() => window.__out.length === 0), 'הטלפונים ממשיכים לשלוח זה לזה בלי סוף');
  // נשמר: בפעם הבאה מתחברים לבד (מי שהקליד — לכתובת, מי שיצר — מחכה)
  assert(await B.page.evaluate((c) => { const p = JSON.parse(localStorage.getItem('yam_off_bt')); return p.code === c && p.role === 'join' && p.addr === 'AA:BB'; }, code), 'החיבור לא נשמר');
  await B.page.evaluate(() => { window.__bt.length = 0; offBt({ t: 'state', s: 'lost' }); document.dispatchEvent(new Event('visibilitychange')); });
  assert(await B.page.evaluate((c) => window.__bt.some((x) => x[0] === 'connect' && x[1] === 'AA:BB' && x[2] === c), code), 'אין חיבור מחדש לבד');
  // קוד לא נכון מהצד השני — מתנתקים
  await A.page.evaluate(() => offBt({ t: 'msg', data: JSON.stringify({ k: 'hi', code: '0000', dev: 'x' }) }));
  assert(await A.page.evaluate(() => window.__bt.some((x) => x[0] === 'stop')), 'קוד לא נכון לא ניתק');
  // 🐞 תקלה באופליין (בהסכמה) עוברת ליומן דרך האתר, ונמחקת אחרי סנכרון עם טלפון מחובר
  await A.page.evaluate(() => { localStorage.setItem('yam_off_diag_ok', '1'); logClientError('בדיקת תקלה אופליין', 'test.js:1'); });
  const codeA2 = await A.page.evaluate(() => offPack());
  const calls = await B.page.evaluate(async (c) => { const got = []; const o = sb; sb = { rpc: (n, a) => { got.push([n, a]); return Promise.resolve({ data: null, error: null }); } }; await offMerge(c, 'qr'); sb = o; return got; }, codeA2);
  assert(calls.some((c) => c[0] === 'log_client_error' && /בדיקת תקלה/.test(c[1].p_msg) && c[1].p_app === '1.0'), 'התקלה לא הועברה: ' + JSON.stringify(calls).slice(0, 200));
  assert(calls.some((c) => c[0] === 'apk_log' && c[1].p_kind === 'off_open' && /Qin3Ultra/.test(c[1].p_device)), 'האפליקציה האופליין לא נרשמה ב"מי הוריד"');
  assert(calls.some((c) => c[0] === 'apk_log' && c[1].p_kind === 'off_sync' && c[1].p_src === 'site-qr'), 'החיבור לא נספר ב"כמה מחוברים": ' + JSON.stringify(calls).slice(0, 300));
  const again = await B.page.evaluate(async (c) => { const got = []; const o = sb; sb = { rpc: (n, a) => { got.push([n, a]); return Promise.resolve({ data: null, error: null }); } }; await offMerge(c, 'qr'); sb = o; return got; }, codeA2);
  assert(!again.some((c) => c[0] === 'apk_log'), 'אותו חיבור נספר פעמיים באותה כניסה');
  const codeB = await B.page.evaluate(async () => { const o = sb; sb = { rpc: () => Promise.resolve({}) }; const c = await offPack(); sb = o; return c; });
  await A.page.evaluate((c) => offMerge(c, 'qr'), codeB);
  assert(await A.page.evaluate(() => !localStorage.getItem('yam_off_diag')), 'התקלות לא נמחקו אחרי שהגיעו');
  // 🔒 קוד זבל / קוד של עצמו לא משנים כלום
  const before = await names(A);
  await A.page.evaluate(async (c) => { await offMerge('YAM1zAAAAAAAAAAAAAAAA', 'code'); await offMerge(c, 'code'); }, await A.page.evaluate(() => offPack()));
  assert((await names(A)) === before, 'קוד לא תקין שינה את הרשימה');
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await test('🧠 סנכרון חוזר אחרי כמה ימים: בלי כפילויות, רשימה חדשה מזוהה, מחיקות ועריכות עוברות ולא חוזרות', async () => {
  const OFFUA = 'Mozilla/5.0 (Linux; Android 11; Qin3Ultra) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2 YamShoppingOffline/1.0';
  const A = await newPage({ userAgent: OFFUA });
  const B = await newPage();
  const sync = async () => { const a = await A.page.evaluate(() => offPack()); const b = await B.page.evaluate(() => offPack());
    const rb = await B.page.evaluate((c) => offMerge(c, 'code'), a); const ra = await A.page.evaluate((c) => offMerge(c, 'code'), b); return [ra, rb]; };
  const view = (pg) => pg.page.evaluate(() => state.lists.map((l) => l.name + ':' + l.items.map((i) => i.n + (i.done ? '✓' : '') + (i.q ? '×' + i.q : '')).sort().join(',')).sort().join(' | '));
  // יום ראשון: בכל טלפון רשימת "סופר" משלו, ו"חלב" בשניהם
  await A.page.evaluate(() => { addItem('חלב', ''); addItem('לחם', ''); });
  await B.page.evaluate(() => { addItem('חלב', ''); addItem('ביצים', ''); });
  await sync(); await sync();
  const v1 = await view(A);
  assert(v1 === await view(B), 'הטלפונים לא זהים: ' + v1 + ' ≠ ' + (await view(B)));
  assert(v1 === 'סופר:ביצים,חלב,לחם', 'כפילות אחרי הסנכרון הראשון: ' + v1);
  // באמצע השבוע: באופליין מוחקים לחם ומסמנים חלב; באתר מוסיפים אורז, משנים כמות, ופותחים רשימה חדשה
  await A.page.evaluate(() => { const l = state.lists[0]; const i = l.items.findIndex((x) => x.n === 'לחם'); tombAdd('items', [l.items[i]]); l.items.splice(i, 1);
    const m = l.items.find((x) => x.n === 'חלב'); m.done = true; m.ts = Date.now() + 5; save(); });
  await B.page.evaluate(() => { addItem('אורז', ''); const e = state.lists[0].items.find((x) => x.n === 'ביצים'); e.q = '2'; e.ts = Date.now() + 5;
    state.lists.push({ id: uid(), name: 'פסח', items: [{ id: uid(), n: 'מצות', q: '', c: 'אחר', e: '🛒', done: false, ts: Date.now() }], created: Date.now() }); save(); });
  // יום שלישי: מסנכרנים שוב
  await A.page.waitForTimeout(50); await sync();
  const v2 = await view(A);
  assert(v2 === await view(B), 'אחרי הסנכרון השני הטלפונים לא זהים: ' + v2 + ' ≠ ' + (await view(B)));
  assert(v2 === 'סופר:אורז,ביצים×2,חלב✓ | פסח:מצות', 'מצב שגוי אחרי יום שלישי: ' + v2);
  // סנכרון נוסף בלי שינויים: כלום לא זז
  const [ra, rb] = await sync();
  assert(!ra.add && !ra.upd && !ra.del && !rb.add && !rb.upd && !rb.del, 'סנכרון בלי שינויים שינה משהו: ' + JSON.stringify([ra, rb]));
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await test('🕰️ סנכרון חי עם אופליין ששעונו זז: סימון עובר, מה שנמחק באתר לא חוזר (גם רשימה שנמחקה מזמן)', async () => {
  const OFFUA = 'Mozilla/5.0 (Linux; Android 11; Qin3Ultra) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2 YamShoppingOffline/1.1';
  const BT = () => { window.__out = []; const off = /Offline/.test(navigator.userAgent);
    // טלפון בלי אינטרנט: השעון שלו מאחר בשלוש שעות
    if (off && !window.__skewed) { window.__skewed = 1; const n = Date.now.bind(Date); Date.now = () => n() - 3 * 3600e3; }
    window.YamApp = { appInfo: () => JSON.stringify(off ? { offline: true, offApp: true, ver: '1.1' } : { ver: '2.2' }), btState: () => '{"has":true,"on":true}',
      btListen() {}, btJoin() {}, btConnect() {}, btStop() {}, btSend: (t) => { window.__out.push(t); return true; } }; };
  const A = await newPage({ userAgent: OFFUA, init: BT });
  const B = await newPage({ init: BT });
  // האתר "מחובר לאינטרנט" (בבדיקות אין ענן) — כמו באמת
  await B.page.evaluate(() => { sb = sb || {}; });
  const pump = async () => { for (let k = 0; k < 3; k++) { for (const [x, y] of [[A, B], [B, A]]) { const m = await x.page.evaluate(() => window.__out.splice(0)); for (const d of m) await y.page.evaluate((d) => offBt({ t: 'msg', data: d }), d); } await A.page.waitForTimeout(1500); } };
  const names = (pg) => pg.page.evaluate(() => state.lists.map((l) => l.name + ':' + l.items.map((i) => i.n + (i.done ? '✓' : '')).sort().join(',')).sort().join(' | '));
  await B.page.evaluate(() => { addItem('חלב', ''); addItem('לחם', ''); state.lists.push({ id: uid(), name: 'ישנה', items: [{ id: uid(), n: 'קמח', q: '', c: 'אחר', e: '🛒', done: false, ts: Date.now() - 60 * 864e5 }], created: Date.now() - 60 * 864e5 }); save(); });
  await A.page.evaluate(() => offBt({ t: 'state', s: 'live', name: 'Galaxy', addr: '11:22' }));
  await B.page.evaluate(() => offBt({ t: 'state', s: 'live', name: 'Qin', addr: 'AA:BB' }));
  await pump();
  assert((await names(A)) === (await names(B)), 'אחרי החיבור לא זהים: ' + (await names(A)) + ' ≠ ' + (await names(B)));
  // השעון באופליין תוקן לפי האתר
  const skew = await A.page.evaluate(() => Math.abs(Number(localStorage.getItem('yam_off_clock')) - 3 * 3600e3));
  assert(skew < 60e3, 'השעון באופליין לא תוקן: ' + skew);
  // באופליין מסמנים "חלב" (כמו בלחיצה) — עובר לאתר
  await A.page.evaluate(() => { const i = state.lists.flatMap((l) => l.items).find((x) => x.n === 'חלב'); i.done = !i.done; i.ts = Date.now(); save(); });
  await pump();
  assert(/חלב✓/.test(await names(B)), 'סימון באופליין לא עבר לאתר: ' + (await names(B)));
  // באתר מוחקים "לחם", ואת "ישנה" מחקו מזמן (המחיקה כבר נשכחה) — אף אחד מהם לא חוזר
  await B.page.evaluate(() => { const l = state.lists.find((x) => x.items.some((i) => i.n === 'לחם')); removeItem(l.items.find((i) => i.n === 'לחם').id);
    const old = state.lists.find((x) => x.name === 'ישנה'); state.lists = state.lists.filter((x) => x !== old); delete state.tomb.lists[old.id]; save(); });
  await A.page.evaluate(() => { addItem('אורז', ''); });
  await pump();
  const vb = await names(B), va = await names(A);
  assert(!/לחם/.test(vb) && !/לחם/.test(va), 'מוצר שנמחק באתר חזר: ' + vb + ' / ' + va);
  assert(!/ישנה/.test(vb), 'רשימה שנמחקה מזמן חזרה לאתר: ' + vb);
  assert(/אורז/.test(vb), 'הוספה באופליין לא עברה: ' + vb);
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await test('📷 סורק QR של הסנכרון: ריבוע מלא ורק QR — תמונה של הקוד באופליין מסונכרנת לאתר בסריקה אחת', async () => {
  const OFFUA = 'Mozilla/5.0 (Linux; Android 11; Qin3Ultra) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2 YamShoppingOffline/1.1';
  // A = נגן בלי מצלמה
  const A = await newPage({ userAgent: OFFUA, init: () => { if (navigator.mediaDevices) navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audiooutput', deviceId: 'x', label: '', groupId: '' }]; } });
  // B: הקורא נטען לאט — התמונה נבחרת לפני שהוא מוכן, וצריכה לחכות לו ולא להיבלע
  const B = await newPage({ zxDelay: 2500 });
  await A.page.evaluate(() => { addItem('חומוס', ''); addItem('טחינה', ''); });
  await A.page.evaluate(() => offSyncOpen('qr'));
  await A.page.waitForSelector('#offQr .offqr svg', { timeout: 8000 });
  const many = await A.page.locator('#offQr .offqrn').count();
  assert(!many, 'רשימה קצרה צריכה קוד אחד בלבד');
  const png = await A.page.locator('#offQr .offqr').screenshot();
  await A.page.waitForTimeout(300);
  assert(!(await A.page.locator('#offScan').isVisible()), 'בנגן בלי מצלמה מוצג כפתור סריקה');
  await B.page.evaluate(() => { localStorage.setItem('yamScanPhoto', '1'); offQrScan(); });
  await B.page.waitForSelector('#offQs #offQsPh input', { state: 'attached', timeout: 8000 });
  await B.page.locator('#offQs #offQsPh input').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: png });
  await B.page.waitForFunction(() => !document.querySelector('#offQs'), null, { timeout: 8000 }).catch(async (e) => { throw new Error(e.message + ' HINT=' + await B.page.evaluate(() => (document.querySelector('#offQsHint') || {}).textContent)); });
  // החלון נסגר ברגע שהקוד נקרא; פתיחת החבילה והמיזוג ממשיכים אחריו (unzip אסינכרוני) — מחכים לתוצאה עצמה
  const synced = await B.page.waitForFunction(() => { const n = state.lists.flatMap((l) => l.items.map((i) => i.n)); return n.includes('חומוס') && n.includes('טחינה') && !!document.querySelector('.offsync .offpeers'); }, null, { timeout: 5000 }).then(() => true, () => false);
  assert(synced, 'הסריקה לא סנכרנה');
  // סריקה אחת וזהו — בלי "עכשיו לסרוק בחזרה"
  assert(!(await B.page.evaluate(() => document.body.innerText.includes('בחזרה'))), 'אחרי הסריקה ביקשו לסרוק גם בכיוון ההפוך');
  // 🔗 שורה קטנה: עם מי סונכרן (שם/מכשיר + אופליין + גרסה)
  const pl = await B.page.evaluate(() => (document.querySelector('.offsync .offpeers') || {}).textContent || '');
  assert(/סונכרן עם/.test(pl) && /אופליין 1\.1/.test(pl) && /Android/.test(pl), 'אין שורה של עם מי סונכרן: ' + pl);
  assert(await B.page.evaluate(() => /סונכרן עם .*אופליין/.test(document.querySelector('#btnOff').title)), 'בכפתור 📡 לא כתוב עם מי סונכרן');
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await test('💻 בלוטות\' מהמחשב: מקלידים באתר את הקוד מהטלפון האופליין, מתחברים (Web Bluetooth) והרשימות מסתנכרנות חי', async () => {
  const OFFUA = 'Mozilla/5.0 (Linux; Android 11; Qin3Ultra) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2 YamShoppingOffline/1.4';
  // הטלפון האופליין: הגשר של Bt.java (שולח טקסט, מקבל offBt)
  const A = await newPage({ userAgent: OFFUA, init: () => { window.__out = []; window.YamApp = { appInfo: () => JSON.stringify({ offline: true, offApp: true, ver: '1.4', model: 'Qin3Ultra' }),
    btState: () => '{"has":true,"on":true}', btListen: (c) => window.__ln.push(c), btJoin() {}, btConnect() {}, btStop() {}, keepScreen: (on) => window.__ks.push(on),
    btSend: (t) => { window.__out.push(t); window.__all.push(t); return true; } }; window.__all = []; window.__ks = []; window.__ln = []; } });
  // המחשב: navigator.bluetooth מדומה — מה שנכתב ל-RX נאסף, וה-TX "מודיע" כשמגיעות חתיכות מהטלפון
  const B = await newPage({ init: () => { window.__wb = { req: [], out: [], tx: null };
    const tx = new EventTarget(); tx.startNotifications = async () => tx; window.__wb.tx = tx;
    const rx = { writeValueWithResponse: async (v) => { window.__wb.out.push(Array.from(new Uint8Array(v.buffer || v, v.byteOffset || 0, v.byteLength))); } };
    const dev = new EventTarget(); window.__wb.dev = dev; window.__wb.conn = 0; dev.name = 'Qin3Ultra'; dev.id = 'D1'; dev.gatt = { connected: true, connect: async () => (window.__wb.conn++, { getPrimaryService: async () => ({ getCharacteristic: async (u) => (/0001-/.test(u) ? rx : tx) }) }), disconnect() {} };
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async (o) => { window.__wb.req.push(JSON.stringify(o)); return dev; }, getDevices: async () => [dev] } }); } });
  await A.page.evaluate(() => { addItem('שמן', ''); });
  await B.page.evaluate(() => { addItem('סוכר', ''); });
  // בטלפון: "ליצור קוד" — הקוד מוצג, ונאמר שאפשר להקליד אותו גם במחשב
  await A.page.evaluate(() => offSyncOpen('bt'));
  await A.page.click('#offBtNew');
  await A.page.evaluate(() => offBt({ t: 'state', s: 'wait', code: '4321', ble: '1' }));
  assert(/במחשב/.test(await A.page.locator('#offBtSt').textContent()), 'בטלפון לא כתוב שאפשר להקליד את הקוד במחשב');
  // במחשב: לשונית בלוטות' עם שדה לקוד
  await B.page.evaluate(() => offSyncOpen());
  await B.page.waitForSelector('#offBtCode', { timeout: 5000 });
  await B.page.fill('#offBtCode', '4321');
  await B.page.click('#offBtGo');
  await B.page.waitForFunction(() => window.__wb.req.length, null, { timeout: 5000 });
  assert(/59414d31-0000-4000-8000-000000004321/.test(await B.page.evaluate(() => window.__wb.req[0])), 'החיפוש בדפדפן לא לפי הקוד: ' + (await B.page.evaluate(() => window.__wb.req[0])));
  await A.page.evaluate(() => offBt({ t: 'state', s: 'live', name: 'PC', addr: '', via: 'ble' }));
  const frame = (t) => { const b = Buffer.from(t, 'utf8'), f = Buffer.alloc(8 + b.length); f.writeUInt32BE(0x59414d31, 0); f.writeUInt32BE(b.length, 4); b.copy(f, 8); return [...f]; };
  const pump = async () => { for (let k = 0; k < 3; k++) {
    // טלפון → מחשב: בחתיכות של 20 בתים, כמו notify בלי MTU גדול
    for (const t of await A.page.evaluate(() => window.__out.splice(0))) { const f = frame(t);
      await B.page.evaluate((f) => { for (let i = 0; i < f.length; i += 20) { const e = new Event('characteristicvaluechanged'); const u = new Uint8Array(f.slice(i, i + 20)); Object.defineProperty(e, 'target', { value: { value: new DataView(u.buffer) } }); window.__wb.tx.dispatchEvent(e); } }, f); }
    // מחשב → טלפון: מחברים את החתיכות ומפרקים להודעות
    const bytes = Buffer.from((await B.page.evaluate(() => window.__wb.out.splice(0))).flat());
    for (let i = 0; i + 8 <= bytes.length;) { const n = bytes.readUInt32BE(i + 4); await A.page.evaluate((d) => offBt({ t: 'msg', data: d }), bytes.subarray(i + 8, i + 8 + n).toString('utf8')); i += 8 + n; }
    await A.page.waitForTimeout(250); } };
  await pump();
  const names = (X) => X.page.evaluate(() => state.lists.flatMap((l) => l.items.map((i) => i.n)).sort().join(','));
  assert((await names(A)) === (await names(B)) && /שמן/.test(await names(B)) && /סוכר/.test(await names(A)), 'אחרי החיבור למחשב לא זהים: ' + (await names(A)) + ' ≠ ' + (await names(B)));
  assert(/מחובר/.test(await B.page.locator('#offBtSt').textContent()), 'במחשב לא כתוב שמחובר');
  // מי הוסיף עובר גם הוא: "👤 השם" ליד המוצר בצד השני
  const byA = await A.page.evaluate(() => (state.lists.flatMap((l) => l.items).find((i) => i.n === 'שמן') || {}).by || '');
  const byB = await B.page.evaluate(() => (state.lists.flatMap((l) => l.items).find((i) => i.n === 'שמן') || {}).by || '');
  assert(byA && byA === byB, 'מי הוסיף לא עבר למחשב: ' + byA + ' / ' + byB);
  // שינוי במחשב עובר לטלפון מיד (חי)
  await B.page.evaluate(() => { addItem('קפה', ''); });
  await B.page.waitForTimeout(1500); await pump();
  assert(/קפה/.test(await names(A)), 'שינוי במחשב לא עבר לטלפון');
  // ✨ עדכון לאתר בזמן חיבור, בדפדפן שלא זוכר את הטלפון (בלי getDevices): לא נטען מחדש (זה היה מנתק), רק "יש גרסה חדשה"
  const upd = (gd) => B.page.evaluate(async (gd) => { window.__mark = 1; const g = navigator.bluetooth.getDevices; if (!gd) navigator.bluetooth.getDevices = undefined;
    let et = '"a"'; const f = window.fetch; window.fetch = (u, o) => (u === '/' && o && o.method === 'HEAD' ? Promise.resolve(new Response(null, { headers: { etag: et } })) : f(u, o));
    await check66(true); et = '"b"'; await check66(true); navigator.bluetooth.getDevices = g; }, gd);
  await B.page.evaluate(() => closeSheet()); await upd(false); await B.page.waitForTimeout(400);
  assert(await B.page.evaluate(() => window.__mark === 1 && !!document.querySelector('#upd66')), 'עדכון לאתר טען מחדש את הדף באמצע חיבור בלוטות\'');
  // 🔄 עדכון לאתר כשהדפדפן זוכר את הטלפון: האתר מתעדכן לבד (נטען מחדש) ומתחבר שוב לבד לאותו טלפון, בלי קוד ובלי חלון בחירה
  await B.page.evaluate(() => closeSheet());
  await Promise.all([B.page.waitForEvent('load', { timeout: 8000 }), upd(true)]);
  await B.page.waitForFunction(() => window.__wb.conn >= 1, null, { timeout: 8000 });
  assert((await B.page.evaluate(() => window.__wb.req.length)) === 0, 'אחרי טעינה מחדש נפתח חלון הבחירה');
  await pump(); await B.page.evaluate(() => { addItem('דבש', ''); }); await B.page.waitForTimeout(1500); await pump();
  assert(/דבש/.test(await names(A)), 'אחרי טעינה מחדש של האתר שינוי לא עבר לטלפון');
  await B.page.evaluate(() => offSyncOpen('bt')); await B.page.waitForSelector('#offBtSt', { timeout: 5000 });
  assert(/מחובר/.test(await B.page.locator('#offBtSt').textContent()), 'אחרי טעינה מחדש לא כתוב שמחובר');
  // 🔌 החיבור נקטע — המחשב מתחבר שוב לבד (בלי חלון הבחירה) ושולח שוב הכל
  await B.page.evaluate(() => window.__wb.dev.dispatchEvent(new Event('gattserverdisconnected')));
  assert(/מתחבר שוב/.test(await B.page.locator('#offBtSt').textContent()), 'אחרי ניתוק לא כתוב שמתחבר שוב');
  await B.page.waitForFunction(() => window.__wb.conn >= 2 && /מחובר/.test(document.querySelector('#offBtSt').textContent), null, { timeout: 5000 });
  assert((await B.page.evaluate(() => window.__wb.req.length)) === 0, 'בחיבור מחדש נפתח שוב חלון הבחירה'); // (מאז הטעינה מחדש)
  await B.page.evaluate(() => { addItem('אורז', ''); }); await B.page.waitForTimeout(1500); await pump();
  assert(/אורז/.test(await names(A)), 'אחרי חיבור מחדש שינוי במחשב לא עבר');
  // 📦 שינוי בזמן חיבור חי שולח רק את הרשימה שהשתנתה, ובלי תמונות; התמונה נשארת בטלפון שצילם
  await A.page.evaluate(() => { const l = { id: 'zz-other', name: 'פארם', items: [], created: Date.now() }; state.lists.push(l); save(); });
  await A.page.waitForTimeout(1500); await pump();
  await A.page.evaluate(() => { const it = state.lists.find((l) => l.id === state.active).items.find((i) => i.n === 'שמן'); it.img = 'data:image/jpeg;base64,AAAA'; it.ts = Date.now(); save(); });
  await A.page.waitForTimeout(1500);
  const sent = await A.page.evaluate(async () => { const o = window.__out.slice(-1)[0]; const d = JSON.parse(o).d; return JSON.parse(await (async () => { const b = Uint8Array.from(atob(d.slice(5).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((d.length - 5 + 3) % 4)), (c) => c.charCodeAt(0)); return new TextDecoder().decode(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); })()); });
  assert(sent.lists.length === 1 && !JSON.stringify(sent).includes('base64,AAAA'), 'נשלחה כל החבילה / עם תמונה: ' + sent.lists.length);
  await pump();
  assert(await A.page.evaluate(() => !!state.lists.find((l) => l.id === state.active).items.find((i) => i.n === 'שמן').img), 'התמונה נמחקה בטלפון שצילם');
  // ➕ מוצר שנוסף לרשימה שלא פתוחה — כתוב לאיזו רשימה
  await A.page.evaluate(() => { state.lists.find((l) => l.id === 'zz-other').items.push({ id: 'p1', n: 'שמפו', ts: Date.now(), done: false }); save(); });
  await A.page.waitForTimeout(1500);
  const msgs = []; await B.page.exposeFunction('__fl', (m) => msgs.push(m)); await B.page.evaluate(() => { const f = flash; flash = (m) => { window.__fl(String(m)); return f(m); }; });
  await pump();
  assert(msgs.some((m) => /פארם/.test(m)), 'לא כתוב לאיזו רשימה נוסף: ' + msgs.join(' | '));
  // ✔️ הטלפון מאשר כל חבילה שקיבל, ובזמן החיבור המסך נשאר דלוק
  assert(await A.page.evaluate(() => window.__all.some((t) => JSON.parse(t).k === 'ok')), 'הטלפון לא שלח אישור קבלה');
  assert(await A.page.evaluate(() => window.__ks[window.__ks.length - 1] === true), 'המסך לא נשאר דלוק בזמן החיבור');
  // 📦 חבילה שהלכה לאיבוד (לא חזר אישור) — נשלחת שוב, מלאה
  await A.page.evaluate(() => { addItem('מלח', ''); });
  await A.page.waitForTimeout(1500);
  assert((await A.page.evaluate(() => window.__out.splice(0).length)) > 0, 'השינוי לא נשלח');
  await A.page.waitForFunction(() => window.__out.some((t) => JSON.parse(t).k === 'pk'), null, { timeout: 25000 });
  await pump();
  assert(/מלח/.test(await names(B)), 'חבילה שאבדה לא נשלחה שוב');
  // 🔢 "ליצור קוד" שוב אחרי ניתוק: החזרה מחלון "להיות גלוי" לא מחזירה לקוד הישן
  await A.page.evaluate(() => { offBt({ t: 'state', s: 'lost' }); offSyncOpen('bt'); });
  assert(await A.page.evaluate(() => window.__ks[window.__ks.length - 1] === false), 'המסך נשאר דלוק אחרי הניתוק');
  await A.page.evaluate(() => { window.__ln = []; });
  await A.page.click('#offBtNew');
  await A.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const ln = await A.page.evaluate(() => window.__ln);
  assert(ln.length === 1 && ln[0] !== '4321', 'הטלפון חזר לקוד הישן: ' + ln.join(','));
  // 📧 בקוד שיתוף באתר יש "לשלוח במייל", ובאופליין אין
  await B.page.evaluate(() => offSyncOpen('code')); await B.page.waitForSelector('#offMail', { timeout: 5000 });
  await A.page.evaluate(() => offSyncOpen('code')); await A.page.waitForSelector('#offMine', { timeout: 5000 });
  assert(!(await A.page.locator('#offMail').count()), 'באופליין יש כפתור מייל');
  // 📅 באופליין ובאתר: תאריך עברי ופרשה מעל הרשימה, ובלחיצה — זמני היום
  await A.page.evaluate(() => closeSheet && closeSheet());
  const hl = await A.page.locator('.hcline').textContent();
  assert(/תשפ|תשצ/.test(hl) && /(פרשת|שבת:)/.test(hl), 'אין תאריך עברי / פרשה באופליין: ' + hl);
  assert(/(פרשת|שבת:)/.test(await B.page.locator('.hcline').textContent()), 'אין לוח עברי באתר');
  await A.page.click('.hcline'); await A.page.waitForSelector('.hczm', { timeout: 5000 });
  assert(/הנץ החמה/.test(await A.page.locator('.hczm').textContent()), 'אין זמני היום');
  await B.page.evaluate(() => closeSheet && closeSheet()); await B.page.click('.hcline'); await B.page.waitForSelector('.hczm', { timeout: 5000 });
  assert(await B.page.locator('#hcGeo').count() && !(await A.page.locator('#hcGeo').count()), 'כפתור מיקום מדויק: באתר כן, באופליין לא');
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await test('📁 קובץ סנכרון בכבל USB: נשמר באופליין, נפתח באתר — ובחזרה', async () => {
  const OFFUA = 'Mozilla/5.0 (Linux; Android 11; Qin3Ultra) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2 YamShoppingOffline/1.4';
  const A = await newPage({ userAgent: OFFUA, init: () => { window.__f = []; window.YamApp = { appInfo: () => JSON.stringify({ offline: true, offApp: true, ver: '1.4' }), saveSyncFile: (n, t) => window.__f.push([n, t]) }; } });
  const B = await newPage();
  await A.page.evaluate(() => addItem('אטריות', ''));
  await B.page.evaluate(() => addItem('פסטה', ''));
  await A.page.evaluate(() => offSyncOpen('file')); await A.page.click('#offFileSave');
  await A.page.waitForFunction(() => window.__f.length, null, { timeout: 5000 });
  const [n, t] = await A.page.evaluate(() => window.__f[0]);
  assert(/^yam-sync-\d{8}-\d{4}\.txt$/.test(n) && t.startsWith('YAM1'), 'הקובץ באופליין: ' + n);
  await B.page.evaluate(() => offSyncOpen('file'));
  await B.page.locator('#offFileOpen input').setInputFiles({ name: n, mimeType: 'text/plain', buffer: Buffer.from(t) });
  await B.page.waitForFunction(() => state.lists.some((l) => l.items.some((i) => i.n === 'אטריות')), null, { timeout: 5000 });
  // ובחזרה: האתר שומר קובץ (הורדה), והאופליין פותח אותו
  const [dl] = await Promise.all([B.page.waitForEvent('download'), B.page.click('#offFileSave')]);
  const back = fs.readFileSync(await dl.path());
  await A.page.evaluate(() => offSyncOpen('file'));
  await A.page.locator('#offFileOpen input').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: back });
  await A.page.waitForFunction(() => state.lists.some((l) => l.items.some((i) => i.n === 'פסטה')), null, { timeout: 5000 });
  assert(!A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await test('🎤🏠🔔 אפליקציה 2.2: כמה מוצרים בקול בלי פסיקים, וידג\'ט הרשימה, ומעקב מבצעים שעובר לאפליקציה', async () => {
  // הגשרים של 2.2 — כמו באפליקציה
  const init = () => { window.__w = []; window.__d = []; window.YamApp = { appInfo: () => JSON.stringify({ ver: '2.2', bg: true }), setWidget: (j) => window.__w.push(JSON.parse(j)), setDealWatch: (j) => window.__d.push(JSON.parse(j)) }; };
  const { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2', init });
  const said = async (t) => page.evaluate(async (t) => { curList().items = []; document.querySelector('#inText').value = t; sendCurrent(); await new Promise((r) => setTimeout(r, 700)); return curList().items.map((i) => i.n + (i.q && String(i.q) !== '1' ? '×' + i.q : '')).join('|'); }, t);
  let r = await said('חלב ביצים לחם');
  assert(r === 'חלב|ביצים|לחם', 'הקלטה בלי פסיקים: ' + r);
  r = await said('שתי חלב שלוש ביצים');
  assert(r === 'חלב×2|ביצים×3', 'כמויות בהקלטה: ' + r);
  r = await said('גבינה צהובה עגבניות');
  assert(r === 'גבינה צהובה|עגבניות×1 ק״ג', // עגבניות נמכרות לפי קילו (js/093-weigh.js)
    'מוצר משתי מילים נשבר: ' + r);
  r = await said('אפונה וגזר');
  assert(r === 'אפונה וגזר', 'אפונה וגזר התפרק: ' + r);
  // וידג'ט: אחרי שמירה — שם הרשימה, 4 מוצרים שלא נקנו ו"ועוד"
  await page.evaluate(() => { curList().items = []; ['חלב', 'לחם', 'ביצים', 'אורז', 'סוכר', 'קמח'].forEach((n) => addItem(n, '')); curList().items[0].done = true; save(); });
  await page.waitForTimeout(1900);
  const w = await page.evaluate(() => window.__w[window.__w.length - 1]);
  assert(w && w.items.length === 4 && w.more === 1 && !w.items.includes('חלב') && w.title, 'וידג\'ט: ' + JSON.stringify(w));
  // מעקב מבצעים: ההגדרה עוברת לאפליקציה, והאתר לא בודק בעצמו
  await page.evaluate(() => { state.dealWatch = { on: true, stores: [{ k: 'shufersal:12' }], what: 'words', words: 'במבה, חלב', seen: { 'shufersal:12': ['abc'] }, base: true }; save(); });
  await page.waitForTimeout(1900);
  const d = await page.evaluate(() => window.__d[window.__d.length - 1]);
  assert(d && d.on && d.stores[0] === 'shufersal:12' && d.words.includes('במבה') && d.seen['shufersal:12'][0] === 'abc', 'מעקב מבצעים לא עבר: ' + JSON.stringify(d));
  assert(await page.evaluate(async () => (await dwCheck85(true)) === 0), 'האתר בודק בעצמו גם כשהאפליקציה בודקת');
  await page.evaluate(() => { state.dealWatch.on = false; save(); }); await page.waitForTimeout(1900);
  assert(await page.evaluate(() => window.__d[window.__d.length - 1].on === false), 'כיבוי המעקב לא עבר לאפליקציה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📴 הורדת האפליקציה האופליין מתוך האפליקציה הרגילה: נשמרת ישר בתיקיית ההורדות (בלי דפדפן)', async () => {
  const init = () => { window.__saved = []; window.YamApp = { appInfo: () => '{"ver":"2.2"}', saveFile: (n, t, b) => window.__saved.push([n, t, b.length]) }; };
  const { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 YamShoppingApp/2.2', init });
  await page.evaluate(() => document.querySelector('#btnMenu').click()); await page.waitForTimeout(300);
  assert(await page.evaluate(() => !!document.querySelector('#r2s4 [data-r2s="offapp"]')), 'אין "האפליקציה האופליין" בכרטיס האפליקציה בהגדרות');
  await page.evaluate(() => document.querySelector('#hMenu').classList.remove('open'));
  await page.evaluate(() => offDlSheet()); await page.waitForTimeout(300);
  await page.click('#offDl');
  await page.waitForFunction(() => window.__saved.length > 0, null, { timeout: 15000 });
  const s = await page.evaluate(() => window.__saved[0]);
  assert(s[0] === 'yamshopping-offline.apk' && /android\.package-archive/.test(s[1]) && s[2] > 1000000, 'הקובץ לא נשמר: ' + JSON.stringify(s));
  assert(await page.evaluate(() => /נשמר/.test(document.querySelector('#offDl').textContent) && !!document.querySelector('.offsaved')), 'אין הודעה שהקובץ נשמר');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔁 חוזרים אחרי שבוע: המכשיר שולח רק מקור + יום פעם אחת, ובבק אופיס רואים לפי מקור ולפי שבוע', async () => {
  const { ctx, page, errors } = await newPage();
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const run = (src, d, ret) => page.evaluate(([src, d, ret]) => { window.__rc = []; sb = { rpc: (n, a) => { window.__rc.push([n, a]); return Promise.resolve({ error: null }); } };
    localStorage.setItem('yam_src', src); if (d) localStorage.setItem('yam_src_day', d); else localStorage.removeItem('yam_src_day');
    if (ret) localStorage.setItem('yam_src_ret', ret); else localStorage.removeItem('yam_src_ret'); srcVisit40();
    return new Promise((r) => setTimeout(() => r({ calls: window.__rc, ret: localStorage.getItem('yam_src_ret') || '' }), 50)); }, [src, d, ret]);
  let r = await run('qr-shul', day(10));
  assert(r.calls.length === 1 && r.calls[0][0] === 'visit_src_return' && r.calls[0][1].p_src === 'qr-shul' && r.calls[0][1].p_day === day(10) && Object.keys(r.calls[0][1]).length === 2 && r.ret === '1', 'חזר אחרי 10 ימים — לא נספר: ' + JSON.stringify(r));
  r = await run('qr-shul', day(10), '1');
  assert(!r.calls.length, 'נספר פעמיים: ' + JSON.stringify(r));
  r = await run('qr-shul', day(3));
  assert(!r.calls.length && !r.ret, 'נספר לפני שעבר שבוע: ' + JSON.stringify(r));
  r = await run('qr-shul', day(90));
  assert(!r.calls.length && r.ret === '0', 'אחרי חודשיים — צריך להפסיק לבדוק: ' + JSON.stringify(r));
  r = await run('existing', day(10));
  assert(!r.calls.length, 'משתמש ותיק נספר: ' + JSON.stringify(r));
  // מבקר חדש: נשמר יום הביקור הראשון, ונשלח רק המקור
  r = await page.evaluate(() => { localStorage.removeItem('yam_src'); localStorage.removeItem('yam_src_day'); window.__rc = []; sb = { rpc: (n, a) => { window.__rc.push([n, a]); return Promise.resolve({ error: null }); } }; state.user = null; srcVisit40();
    return { calls: window.__rc, day: localStorage.getItem('yam_src_day') }; });
  assert(r.calls.length === 1 && r.calls[0][0] === 'visit_src' && r.day === new Date().toISOString().slice(0, 10), 'מבקר חדש: ' + JSON.stringify(r));
  const D = { 'rpc:admin_visit_sources': [{ src: 'whatsapp', visits: 120, signups: 18, week_old: 10, active7: 6, ret_base: 90, returned: 27 }, { src: 'qr-shul', visits: 40, signups: 9, week_old: 5, active7: 4, ret_base: 30, returned: 15 }, { src: 'google', visits: 60, signups: 4, week_old: 2, active7: 1, ret_base: 50, returned: 6 }, { src: 'direct', visits: 8, signups: 1, week_old: 0, active7: 0, ret_base: 0, returned: 0 }],
    'rpc:admin_visit_return_weeks': [{ week: '2026-11-15', visits: 35, returned: 9, partial: true }, { week: '2026-11-08', visits: 64, returned: 19, partial: false }, { week: '2026-11-01', visits: 51, returned: 13, partial: false }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; state.user = { id: 'me', name: 'מנהל', email: 'owner@x.com' }; openBO('guests'); }, D);
  await page.waitForTimeout(700);
  const t = await page.$eval('#src40', (e) => e.innerText);
  assert(/27 מתוך 90/.test(t) && /\(30%\)/.test(t) && /15 מתוך 30/.test(t) && /מי חוזר — לפי שבוע/.test(t) && /8\.11–14\.11/.test(t) && /חלקי/.test(t), 'בק אופיס: ' + t.slice(0, 600));
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 1366, height: 1000 }); await page.waitForTimeout(300);
    await page.locator('#src40').screenshot({ path: process.env.SHOTS + '/1-מחשב-מקור-וחזרה.png' });
    await page.setViewportSize({ width: 412, height: 900 }); await page.waitForTimeout(300);
    await page.locator('#src40').screenshot({ path: process.env.SHOTS + '/2-טלפון-מקור-וחזרה.png' });
  }
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📣 הסל הזול: בחירת המוצרים בבק אופיס (קבוע / מבחר יומי), הסל של האתר או שלי, שם ויום ההשוואה בתמונה, צבע לפרו, ומי השתמש ושיתף', async () => {
  const prods = [{ code: '7290000000011', name: 'טחינה 500 גרם', manufacturer: 'צבר', stores: 1200, chains: 22 }, { code: '7290000000028', name: 'במבה 80 גרם', manufacturer: 'אסם השקעות בע"מ', stores: 1800, chains: 26 }, { code: '7290000000035', name: 'רוטב מיוחד', manufacturer: 'מחלבת יטבתה', stores: 300, chains: 6 }];
  const api = (r) => { const u = new URL(r.request().url()); const j = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (u.pathname.endsWith('/products')) return j(prods);
    if (u.pathname.endsWith('/health')) return j({ ok: true, updated: 1795678052 });
    if (u.pathname.endsWith('/stores')) return j([{ store: 'a:1', name: 'סניף א' }, { store: 'b:1', name: 'סניף ב' }, { store: 'c:1', name: 'און ליין' }]);
    if (u.pathname.endsWith('/compare')) { const it = u.searchParams.get('items').split('|'); const st = u.searchParams.get('stores').split(',');
      return j({ stores: st.map((k, n) => ({ store: k, chain: 'C' + n, chain_name: 'רשת ' + (n + 1), name: 'סניף ' + (n + 1), address: '', city: 'בני ברק', found: it.length, total: 50 + n * 7, regular: 50 + n * 7,
        lines: it.map((x) => ({ q: x.split('#')[0], found: true, code: x.split('#')[1], name: 'שם בקובץ ' + x.split('#')[1].slice(-2) })) })) }); }
    return r.abort(); };
  // 1) בק אופיס
  const { ctx, page, errors } = await newPage({ priceApi: api });
  const pool = [['א', '7290000000101'], ['ב', '7290000000102'], ['ג', '7290000000103'], ['ד', '7290000000104'], ['ה', '7290000000105'], ['ו', '7290000000106']];
  const pk = await page.evaluate((pool) => { const c = { items: pool, mode: 'daily', count: 4 }, d = new Date('2026-11-26T10:00:00Z'), a = SalPick.pick(c, d), b = SalPick.pick(c, d);
    return { n: a.length, same: JSON.stringify(a) === JSON.stringify(b), fixed: SalPick.pick({ items: pool }).length, def: SalPick.pick({ items: [['x', '1']] }).length }; }, pool);
  assert(pk.n === 4 && pk.same && pk.fixed === 6 && pk.def === 12, 'בחירת המוצרים: ' + JSON.stringify(pk));
  // 🤖 האתר בוחר: לכל מילת חיפוש המוצר שבהכי הרבה סניפים, בלי שני מאותו סוג, בלי מוצר שנמכר במעט סניפים; ולפני חנוכה — סל לחג (שמן מהסל הרגיל, כי יש בו כבר שמן, ומשלימים מהסל הרגיל)
  const au = await page.evaluate(async () => { const P = { 'חלב': [{ code: '1', name: 'חלב תנובה 3%', manufacturer: 'תנובה', stores: 1500 }, { code: '2', name: 'חלב טרה 3%', manufacturer: 'טרה', stores: 1700 }],
      'חלב 1%': [{ code: '3', name: 'חלב יטבתה 1%', manufacturer: 'יטבתה', stores: 1600 }], 'במבה': [{ code: '4', name: 'במבה 80 גרם', manufacturer: 'אסם', stores: 1800 }],
      'רוטב': [{ code: '5', name: 'רוטב מיוחד', stores: 300 }], 'שמן קנולה': [{ code: '6', name: 'שמן קנולה 1 ליטר', manufacturer: 'שמן', stores: 1400 }] };
    const search = (q) => Promise.resolve(P[q] || []);
    const a = await SalPick.auto({ terms: ['חלב', 'חלב 1%', 'במבה', 'רוטב'], search, count: 12, date: new Date('2026-11-20T10:00:00Z') });
    const base = [['חלב תנובה 1 ליטר', '10'], ['שמן זית 750', '11'], ['במבה 80', '12']];
    const h = await SalPick.holidayBasket({ search, base, date: new Date('2026-12-04T10:00:00Z') });
    const none = await SalPick.holidayBasket({ search, base, date: new Date('2026-12-20T10:00:00Z') });
    return { a: a.map((i) => i[1]).join(','), h: h && h.name + ':' + h.items.map((i) => i[1]).join(',') + '/' + h.only.map((i) => i[1]).join(','), none }; });
  assert(au.a === '2,4' && au.h === 'חנוכה:11,10,12/11' && au.none === null, 'האתר בוחר / הסל לחג: ' + JSON.stringify(au));
  await page.evaluate((pool) => { window.__up = []; sb = __stub({ 'site_config:one': { value: { items: pool, mode: 'daily', count: 4 } }, 'rpc:admin_sal_stats': { people: 3, users: 1, guests: 2, custom: 1, actions: { view: { n: 5, people: 3 }, share: { n: 2, people: 1 } }, days: [], cities: [{ city: 'בני ברק', n: 5, out: 2 }],
      sharers: [{ name: 'דוד', guest: false, n: 2, last: '2026-11-26T12:00:00Z' }], recent: [{ at: '2026-11-26T12:00:00Z', name: 'דוד', guest: false, staff: false, action: 'share', city: 'בני ברק', custom: false, n: 12 }] } }); const f = sb.from; sb.from = (n) => { const q = f(n); return new Proxy(q, { get(t, p) { if (p === 'upsert') return (v) => { window.__up.push(v); return q; }; return t[p]; } }); };
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('sal'); }, pool);
  await page.waitForTimeout(500);
  let bo = await page.$eval('#boMain', (e) => e.textContent);
  assert(bo.includes('כל יום מבחר אחר') && bo.includes('הרשימה (6)') && /היום .* בסל 4 מוצרים/.test(bo), 'בק אופיס: ' + bo.slice(0, 300));
  // 📊 מי השתמש, מי שיתף
  assert(bo.includes('3 אנשים השתמשו') && bo.includes('📤 שיתפו') && bo.includes('דוד — 2 פעמים') && bo.includes('בני ברק 5 (📤 2)'), 'מי השתמש: ' + bo.slice(bo.indexOf('📊'), bo.indexOf('📊') + 400));
  await page.fill('#salQ', 'טחינה'); await page.waitForSelector('[data-addp]');
  // 🏷️ שם החברה בשם המוצר, ומוצר שנמכר במעט סניפים — אי אפשר להוסיף, וכתוב שבשאר החנויות יש מוצר אחר
  const res = await page.$eval('#salRes', (e) => ({ t: e.textContent, off: e.querySelector('[data-addp="7290000000035"]').getAttribute('aria-disabled') === 'true' }));
  assert(res.off && res.t.includes('בשאר החנויות יש מוצר אחר') && res.t.includes('טחינה 500 גרם · צבר') && res.t.includes('רוטב מיוחד · יטבתה'), 'תוצאות החיפוש: ' + JSON.stringify(res));
  // מוצר אפור: לחיצה לא מוסיפה. ולחיצה על שורת ההסבר (מתחת לשם) מוסיפה — פעם ההסבר כיסה את הכפתור ובלע את הלחיצה
  await page.click('[data-addp="7290000000035"]', { force: true }); assert(!(await page.$eval('#boMain table', (e) => e.textContent.includes('7290000000035'))), 'מוצר אפור נוסף לרשימה');
  await page.click('[data-addp="7290000000011"] small');
  await page.click('input[name="salMd"][value="auto"]'); await page.waitForFunction(() => /עוד אין מספיק חיפושים/.test((document.querySelector('#salAuto') || {}).textContent || ''));
  await page.click('[data-rm="0"]'); await page.click('input[name="salMd"][value="fixed"]'); await page.click('#salSave'); await page.waitForTimeout(200);
  const up = await page.evaluate(() => window.__up[0]);
  assert(up && up.key === 'sal' && up.value.mode === 'fixed' && up.value.items.length === 6 && up.value.items.some((i) => i[1] === '7290000000011') && !up.value.items.some((i) => i[0] === 'א') && up.value.items.some((i) => i[0] === 'טחינה 500 גרם · צבר'), 'שמירה: ' + JSON.stringify(up));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
  // 2) הדף: המשתמש משנה את המוצרים, והסל עובר בקישור
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  await ctx2.route(/supabase\.co/, (r) => r.abort()); await ctx2.route(/\/api\/prices\//, api);
  const p2 = await ctx2.newPage(); const err2 = []; p2.on('pageerror', (e) => err2.push(e.message));
  await p2.goto(BASE.replace('index.html', 'sal-zol-hashavua.html') + '?city=' + encodeURIComponent('בני ברק'));
  await p2.waitForSelector('#res li'); assert((await p2.textContent('#lead')).includes('12 מוצרים מוכרים'), 'ברירת המחדל: 12 מוצרים');
  assert((await p2.$$eval('#res li', (l) => l.length)) === 2, 'סניף "און ליין" לא אמור להיכנס');
  await p2.click('#srcMine'); await p2.click('[data-del="0"]'); await p2.fill('#edQ', 'במבה'); await p2.waitForSelector('[data-add]'); await p2.click('[data-add="7290000000028"]');
  await p2.click('#edSave'); await p2.waitForFunction(() => document.querySelector('#h1').textContent.startsWith('הסל שלי'));
  const c = await p2.evaluate(() => ({ url: __sal.cur.url, n: __sal.basket.length, mine: JSON.parse(localStorage.getItem('yam_sal_mine') || '[]').length }));
  assert(c.n === 12 && c.mine === 12 && /&p=[\d,]+7290000000028/.test(c.url), 'עריכה: ' + JSON.stringify(c));
  assert((await p2.evaluate(() => __sal.basket.some((b) => b[0] === 'במבה 80 גרם · אסם'))), 'שם החברה בסל של המשתמש');
  // רשימת המוצרים בתמונה — רק כשמסמנים
  const h = await p2.evaluate(async () => { const px = async () => { const cv = await __sal.draw(1080, 1350); return cv.toDataURL().length; }; const a = await px(); document.querySelector('#showItems').click(); const b = await px(); return { a, b, saved: localStorage.getItem('yam_sal_showitems') }; });
  assert(h.b !== h.a && h.saved === '1', 'רשימת המוצרים בתמונה: ' + JSON.stringify(h));
  // ✍️ השם בתמונה ובדף, ומי שלא פרו לא יכול לבחור צבע
  await p2.fill('#who', 'משפחת כהן');
  const cr = await p2.evaluate(() => ({ t: document.querySelector('#credit').textContent, saved: localStorage.getItem('yam_sal_who') }));
  assert(cr.t === 'נוצר ע״י ים שופינג · המוצרים וההשוואה של משפחת כהן' && cr.saved === 'משפחת כהן', 'קרדיט: ' + JSON.stringify(cr));
  assert(/^ההשוואה נעשתה ביום (ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת) \d+\.\d+\.\d{4} בשעה \d\d:\d\d$/.test(await p2.textContent('#when')), 'מתי נעשתה ההשוואה: ' + (await p2.textContent('#when')));
  await p2.click('[data-col="mint"]');
  const lk = await p2.evaluate(() => ({ hint: !document.querySelector('#proHint').hidden, col: localStorage.getItem('yam_sal_color'), hdr: document.documentElement.style.getPropertyValue('--hdr') }));
  assert(lk.hint && !lk.col && lk.hdr === '#1e3a5f', 'צבע בלי פרו: ' + JSON.stringify(lk));
  // חזרה ל"הסל של האתר" — הסל שלי נשאר שמור
  await p2.click('#srcSite'); await p2.waitForFunction(() => !document.querySelector('#h1').textContent.startsWith('הסל שלי'));
  assert((await p2.evaluate(() => JSON.parse(localStorage.getItem('yam_sal_mine') || '[]').length)) === 12 && (await p2.textContent('#lead')).includes('12 מוצרים מוכרים'), 'חזרה לסל של האתר');
  await p2.click('#srcMine'); await p2.click('#edSave'); await p2.waitForFunction(() => document.querySelector('#h1').textContent.startsWith('הסל שלי'));
  // מי שמקבל קישור עם ?p= רואה את אותו סל (בלי לשמור אצלו)
  const p3 = await ctx2.newPage(); await p3.addInitScript(() => localStorage.clear());
  await p3.goto(c.url.replace('https://www.yamshopping.com/', BASE.replace('index.html', '')).replace(/city=[^&]*/, 'city=' + encodeURIComponent('בני ברק')));
  await p3.waitForSelector('#res li');
  const r3 = await p3.evaluate(() => ({ h1: document.querySelector('#h1').textContent, n: __sal.basket.length, named: __sal.basket.every((b) => b[0] !== b[1]), mine: localStorage.getItem('yam_sal_mine') }));
  assert(r3.h1.startsWith('הסל שלי') && r3.n === 12 && r3.named && !r3.mine, 'קישור עם סל: ' + JSON.stringify(r3));
  assert(!err2.length, err2.join(' | '));
  await ctx2.close();
  // 3) ⭐ משתמש פרו (נבדק בשרת — pro_status): בוחר צבע, והדף והתמונה כותבים "משתמש פרו"
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  const rpc = [], logs = [];
  await ctx4.route(/supabase\.co/, (r) => { const u = r.request().url(); if (u.includes('/rpc/sal_log')) { logs.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, body: '' }); } if (u.includes('/rpc/pro_status')) { rpc.push(r.request().headers().authorization); return r.fulfill({ contentType: 'application/json', body: '{"pro":true}' }); } return r.fulfill({ contentType: 'application/json', body: '[]' }); });
  await ctx4.route(/\/api\/prices\//, api);
  const p4 = await ctx4.newPage(); const err4 = []; p4.on('pageerror', (e) => err4.push(e.message));
  await p4.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.clear(); localStorage.setItem('sb-ygyfodxfbebnkwdcbjrp-auth-token', JSON.stringify({ access_token: 'tok', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', user_metadata: { name: 'יוסי' } } })); } });
  await p4.goto(BASE.replace('index.html', 'sal-zol-hashavua.html') + '?city=' + encodeURIComponent('בני ברק') + '&r=1');
  await p4.waitForSelector('#res li'); await p4.waitForFunction(() => document.querySelector('#credit').textContent.includes('פרו'));
  await p4.click('[data-col="mint"]');
  const pr = await p4.evaluate(() => ({ t: document.querySelector('#credit').textContent, col: localStorage.getItem('yam_sal_color'), hdr: document.documentElement.style.getPropertyValue('--hdr'), hint: document.querySelector('#proHint').hidden, who: document.querySelector('#who').value }));
  assert(rpc[0] === 'Bearer tok' && pr.t === 'נוצר ע״י ים שופינג · ההשוואה של יוסי · ⭐ משתמש פרו' && pr.col === 'mint' && pr.hdr === '#1b7d65' && pr.hint && pr.who === 'יוסי', 'פרו: ' + JSON.stringify(pr));
  const px4 = await p4.evaluate(async () => { const cv = await __sal.draw(1080, 1350); const d = cv.getContext('2d').getImageData(5, 5, 1, 1).data; return [d[0], d[1], d[2]]; });
  assert(Math.abs(px4[0] - 0x1b) < 6 && Math.abs(px4[1] - 0x7d) < 6, 'צבע התמונה של פרו: ' + px4);
  // 📊 נשמר מה עשו: השוואה, הגיעו מתמונה ששותפה (פעם אחת), והורדת תמונה — בלי מזהה אורח כשמחוברים
  await p4.click('#dlPost'); await p4.waitForTimeout(400);
  const acts = logs.map((l) => l.p_action);
  assert(acts.filter((a) => a === 'view').length === 1 && acts.filter((a) => a === 'arrive').length === 1 && acts.includes('post') && logs.every((l) => l.p_city === 'בני ברק' && l.p_guest === null && l.p_n === 12) && !(await p4.evaluate(() => location.search.includes('r=1'))), 'יומן הסל: ' + JSON.stringify(logs));
  assert(!err4.length, err4.join(' | '));
  await ctx4.close();
});

await test('📏 מחירים: שם מוצר ארוך ליד תגית מבצע לא נמעך לאות אחת בשורה (גם כשפותחים אותו במלואו)', async () => {
  const { ctx, page } = await newPage({ viewport: { width: 400, height: 800 } });
  const w = await page.evaluate(() => {
    const row = (full) => '<div class="price-row deal' + (full ? ' full' : '') + '"><div class="price-row-main"><span>🐟</span><b class="pr-prod">פילה סלמון נורווגי 1.4-1.8 קג בדיצה עם עור</b><span class="pr-chain">נתיב החסד</span><span class="verified">✓ רשמי</span><span class="dealbadge">🔥 מבצע: סלמון- 59.9</span><span class="pr-amt">₪59.90</span></div></div>';
    const d = document.createElement('div'); d.className = 'card'; d.style.cssText = 'position:fixed;top:0;right:0;width:376px;z-index:99999'; d.innerHTML = '<div class="grp latest">' + row(false) + row(true) + '</div>'; document.body.appendChild(d);
    const r = [...d.querySelectorAll('.pr-prod')].map((b) => b.getBoundingClientRect().width); d.remove(); return r;
  });
  await ctx.close();
  assert(w[0] >= 80 && w[1] >= 200, 'רוחב שם המוצר: ' + w.map(Math.round).join(' / '));
});

await test('🛡️ חומת הגנה: "מי חסמתי" עם ספק וסיבה, טווח חסום מכסה כתובות בתוכו, ואין "תמיד מותר" לתוקפים', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 900 } });
  const t = (m) => new Date(Date.now() - m * 60e3).toISOString();
  const AD = { country_code: 'AD', country: 'Andorra', org: 'BestDC Limited', hosting: true };
  const D = { security_events: [{ id: 1, src: 'server', kind: 'ssh', ip: '193.47.62.148', n: 10, detail: { min: 60, geo: AD }, at: t(5) },
    { id: 2, src: 'server', kind: 'ssh', ip: '2.57.122.164', n: 12, detail: { min: 60, geo: { org: 'X', hosting: true } }, at: t(6) },
    { id: 3, src: 'server', kind: 'flood', ip: '212.150.10.20', n: 0, detail: { min: 10, geo: { org: 'Bezeq' } }, at: t(7) }],
  shield_load: [], rate_blocks: [], 'site_config:one': { value: { blocked: [{ ip: '193.47.62.0/24', note: 'BestDC SSH', at: t(1), geo: AD }], allow: [] } } };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('shield'); }, D);
  await page.waitForTimeout(2000);
  const r = await page.evaluate(() => ({ list: (document.querySelector('#shLists [data-shpane=blocked]') || {}).textContent || '',
    rows: [...document.querySelectorAll('#shTb tr')].map((tr) => ({ ip: tr.cells[2].textContent, acts: tr.cells[4].textContent })) }));
  assert(r.list.includes('193.47.62.0/24') && r.list.includes('BestDC') && r.list.includes('256') && r.list.includes('ביטול החסימה'), 'הרשימה: ' + r.list.slice(0, 200));
  const row = (ip) => r.rows.find((x) => x.ip.includes(ip)) || { acts: '' };
  assert(row('193.47.62.148').acts.includes('חסום לתמיד') && !row('193.47.62.148').acts.includes('תמיד מותר'), 'כתובת בטווח חסום: ' + row('193.47.62.148').acts);
  assert(!row('2.57.122.164').acts.includes('תמיד מותר') && row('2.57.122.164').acts.includes('כל הטווח'), 'תוקף SSH: ' + row('2.57.122.164').acts);
  assert(row('212.150.10.20').acts.includes('תמיד מותר'), 'הצפה מכתובת רגילה (נטפרי) — אפשר להתיר');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📷 תמונות מוצרים בבק אופיס: מי צילם, מי אישר ומתי, תמונה בגדול, ביטול; ממתינות בתור עם התמונה', async () => {
  for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const { ctx, page, errors } = await newPage({ viewport: vp });
    await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 240; c.height = 320; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 240, 320);
      x.fillStyle = '#1565c0'; x.fillRect(50, 40, 140, 240); x.fillStyle = '#fff'; x.font = 'bold 34px sans-serif'; x.fillText('חלב', 85, 170); window.__img = c.toDataURL('image/jpeg', .8); });
    const img = await page.evaluate(() => window.__img), now = Date.now(), iso = (h) => new Date(now - h * 36e5).toISOString();
    const D = { profiles: [{ id: 'u1', name: 'משה כהן' }, { id: 'me', name: 'מנהל' }],
      product_photos: [{ id: 'p1aaaaaaaa', barcode: '7290004131074', name: 'חלב 3% תנובה', image: img, status: 'approved', created_at: iso(30), by_id: 'u1', credit: 'צילום: משה', reviewed_at: iso(2), reviewed_by: 'me' },
        { id: 'p2bbbbbbbb', barcode: '7290000066318', name: 'קפה נמס', image: img, status: 'approved', created_at: iso(50), by_id: 'u1', credit: '', reviewed_at: iso(26), reviewed_by: 'me' }] };
    await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; window.__ppTab = 'approved'; openBO('pphotos'); }, D);
    await page.waitForTimeout(700);
    const t = await page.evaluate(() => document.querySelector('#boMain').innerText);
    const ov = await page.evaluate(() => [...document.querySelectorAll('#boMain .pp53c')].some((c) => [...c.querySelectorAll('.btn')].some((b) => { const r = b.getBoundingClientRect(), k = c.getBoundingClientRect(); return r.left < k.left - 1 || r.right > k.right + 1; })));
    assert(!ov, 'כפתור יוצא מגבולות הכרטיס');
    assert(/צילם\/ה: משה כהן/.test(t) && /קרדיט: צילום: משה/.test(t) && /✅ מאושרת/.test(t) && /ע״י מנהל/.test(t) && /ביטול האישור/.test(t) && /נדחו \/ הוחלפו/.test(t), 'מאושרות: ' + t.slice(0, 600));
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + (vp.width > 900 ? '1-מאושרות-מחשב' : '3-מאושרות-טלפון') + '.png' });
    await page.click('#boMain [data-ppbig="p1aaaaaaaa"]'); await page.waitForTimeout(200);
    const z = await page.evaluate(() => { const w = document.querySelector('.pp53z img'); return w ? w.getBoundingClientRect().width : 0; });
    assert(z > 200, 'התמונה לא נפתחה בגדול: ' + z);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + (vp.width > 900 ? '2-תמונה-בגדול-מחשב' : '4-תמונה-בגדול-טלפון') + '.png' });
    await page.keyboard.press('Escape'); assert(!(await page.$('.pp53z')), 'Esc לא סגר');
    await page.fill('#ppQ', 'קפה'); const vis = await page.evaluate(() => [...document.querySelectorAll('#boMain .pp53c')].filter((c) => !c.hidden).length);
    assert(vis === 1, 'חיפוש: ' + vis);
    // בתור "ממתין לאישור": תמונה חדשה עם התמונה עצמה, ואפשר לאשר
    D['rpc:staff_pending_items'] = [{ kind: 'photo', ref: 'p3cccccccc', title: '📷 במבה — תמונה חדשה', detail: 'ברקוד 7290000066000', who: 'משה כהן', created_at: iso(0.1), pending: true }];
    D.product_photos = [{ id: 'p3cccccccc', image: img }];
    await page.evaluate((D) => { sb = __stub(D); openBO('pending'); }, D); await page.waitForTimeout(700);
    const pd = await page.evaluate(() => ({ t: document.querySelector('#boMain').innerText, img: !!document.querySelector('#pg-photo img'), btn: !!document.querySelector('#pg-photo [data-pd="photo|p3cccccccc|1"]') }));
    assert(/תמונת מוצר/.test(pd.t) && pd.img && pd.btn, 'ממתין לאישור: ' + JSON.stringify(pd).slice(0, 400));
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + (vp.width > 900 ? '5-ממתין-לאישור-מחשב' : '6-ממתין-לאישור-טלפון') + '.png' });
    // מעבר מהיר למסך אחר בזמן שהתמונות נטענות — בלי "Cannot set properties of null"
    await page.evaluate(() => { window.__ppTab = 'approved'; openBO('pphotos'); openBO('dash'); }); await page.waitForTimeout(600);
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('🕘 עדכוני מחירים: מה כל רשת העלתה, סינון שנשמר, ומעקב אחרי רשת שמביא לפעמון כשהיא מעלה מחירים', async () => {
  const asked = [];
  const now = Math.floor(Date.now() / 1000);
  const G = [{ chain: 'SHUFERSAL', chain_name: 'שופרסל דיל', code: '7290004131074', name: 'חלב תנובה 3% 1 ליטר', old: 7.1, new: 6.5, pct: -8.5, at: now - 600, stores: 12, cities: ['בני ברק'] },
    { chain: 'RAMI_LEVY', chain_name: 'רמי לוי', code: '7290000066318', name: 'במבה 80 גרם', old: 4.9, new: 5.4, pct: 10.2, at: now - 4000, stores: 1, store: { store: '1:1', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'השומר', city: 'בני ברק' } },
    { chain: 'SUPER_SAPIR', chain_name: 'סופר ספיר', code: '7290000171340', name: 'אורז פרסי סוגת 1 ק״ג', old: 11.9, new: 9.9, pct: -16.8, at: now - 5200, stores: 3, cities: ['בני ברק'] },
    { chain: 'SHUFERSAL', chain_name: 'שופרסל דיל', code: '7290000042411', name: 'שמן קנולה 1 ליטר', old: 10.5, new: 11.9, pct: 13.3, at: now - 7000, stores: 8, cities: ['בני ברק'] },
    { chain: 'RAMI_LEVY', chain_name: 'רמי לוי', code: '90162602', name: 'משקה אנרגיה מארז ארבע פחיות 250 מ"ל בטעם מקורי', old: 2.5, new: 5.4, pct: 116, at: now - 7100, stores: 1, kinds: 3, store: { store: '1:2', chain: 'RAMI_LEVY', chain_name: 'רמי לוי', name: 'מרלוג אינטרנט', online: true, city: '' } }];
  let CH = [{ chain: 'SHUFERSAL', name: 'שופרסל דיל', changes: 340, up: 120, down: 220, last: now - 600, updated: now - 900 }, { chain: 'RAMI_LEVY', name: 'רמי לוי', changes: 80, up: 50, down: 30, last: now - 4000, updated: now - 3700 },
    { chain: 'SUPER_SAPIR', name: 'סופר ספיר', changes: 29, up: 9, down: 20, last: now - 5200, updated: now - 5000 }];
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + decodeURIComponent(u.searchParams.toString()));
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (p === '/cities') return json([{ city: 'בני ברק', stores: 40 }]);
    if (p === '/updates') { const q = u.searchParams; const d = q.get('dir'), ch = q.get('chain'), cn = q.get('cname');
      const items = G.filter((g) => (d === 'down' ? g.new < g.old : d === 'up' ? g.new > g.old : true) && (!ch || g.chain === ch) && (!cn || g.chain_name === cn));
      return json({ since: now - 86400, total: items.length, capped: false, items, chains: CH.filter((c) => !ch || c.chain === ch) }); }
    return json([]); };
  for (const [vp, dark, shot] of [[{ width: 390, height: 844 }, false, '1-טלפון'], [{ width: 1280, height: 900 }, false, '2-מחשב'], [{ width: 390, height: 844 }, true, '3-טלפון-מצב-כהה'], [{ width: 360, height: 780 }, false, '4-טלפון-צר-לוח-פרו'], [{ width: 428, height: 900 }, false, '5-טלפון-428-לוח-פרו'], [{ width: 540, height: 900 }, false, '6-מסך-540-לוח-פרו']]) {
    const narrow = shot.includes('לוח-פרו');
    // טלפון צר עם לוח המחירים של פרו: אחוזים ושמות ארוכים לא בורחים מהכרטיס (דווח 12.2026: "116%▲" יצא מחוץ למסך)
    if (narrow && CH.length === 3) CH = CH.concat([{ chain: 'NETIV_HASED', name: 'נתיב החסד אקספרס ירושלים מרכז העיר', changes: 9, up: 8, down: 1, last: now - 6000, updated: now - 6000 }]);
    const { ctx, page, errors } = await newPage({ priceApi, viewport: vp, scale: process.env.SHOTS ? 2 : 1 });
    if (narrow) await page.evaluate(() => window.pro2.__test({ pro: true }));
    await page.evaluate((dark) => { applyConfig('collector', { public: true }); state.me = Object.assign(state.me || {}, { address: { city: 'בני ברק' } }); if (dark) document.body.classList.add('dark'); storesView = 'upd'; setTab('stores'); }, dark);
    await page.waitForSelector('#u95Out .upd95r');
    if (shot === '1-טלפון') {
      assert(asked.some((q) => q.startsWith('/updates') && /city=בני[+ ]ברק/.test(q)), 'לא ביקשנו עדכונים בעיר של המשתמש: ' + asked.join(' , '));
      const txt = await page.locator('#upd95').innerText();
      assert(/חלב תנובה/.test(txt) && /12 סניפים/.test(txt) && /סופר ספיר/.test(txt) && /340 שינויים/.test(txt) && !/זכיין/.test(txt), 'הרשימה או הרשתות: ' + txt);
      assert(!(await page.$('[data-u95code]')) && !(await page.$('#u95Watch')), 'נשאר מעקב אחרי מוצר או תצוגה');
      // רק הוזלות, והבחירה נשמרת
      await page.click('[data-u95dir="down"]'); await page.waitForTimeout(300);
      assert(asked.some((q) => q.startsWith('/updates') && /dir=down/.test(q)), 'הסינון לא נשלח לשרת');
      assert(!/במבה/.test(await page.locator('#u95Out').innerText()), 'התייקרות הופיעה ב"הוזלות"');
      assert(await page.evaluate(() => meData().upd95.p.dir === 'down'), 'הבחירה לא נשמרה');
      await page.click('[data-u95dir="all"]'); await page.waitForTimeout(300);
      // לחיצה על רשת = רק הרשת הזו (לפי השם שמוצג), ושאר הרשתות נשארות לבחירה
      await page.click('[data-u95chain="SHUFERSAL"]'); await page.waitForTimeout(300);
      assert(asked.some((q) => q.startsWith('/updates') && /chain=SHUFERSAL/.test(q) && /cname=שופרסל[+ ]דיל/.test(q)), 'לחיצה על רשת לא סיננה');
      assert(await page.locator('.upd95chip').count() === 3, 'הרשתות האחרות נעלמו אחרי בחירה');
      // 🔔 מעקב אחרי רשת: נשמר, והבדיקה מביאה לפעמון "העלו מחירים חדשים"
      await page.click('[data-u95fol="RAMI_LEVY"]');
      const f = await page.evaluate(() => meData().upd95.follow);
      assert(f.length === 1 && f[0].chain === 'RAMI_LEVY' && f[0].name === 'רמי לוי' && f[0].place === 'city' && f[0].city === 'בני ברק', 'המעקב לא נשמר: ' + JSON.stringify(f));
      assert(await page.locator('.upd95fw').count() === 1, 'אין שורת "במעקב"');
      asked.length = 0;
      await page.evaluate(() => { meData().upd95.follow[0].seen = 1; inbox = []; prefs.nOff = {}; document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForFunction(() => inbox.some((x) => x.id.startsWith('upd:')), null, { timeout: 8000 });
      assert(asked.some((q) => q.startsWith('/updates') && /since=/.test(q) && /chain=RAMI_LEVY/.test(q)), 'בדיקת המעקב לא שאלה על הרשת "מה חדש מאז": ' + asked.join(' , '));
      const it = await page.evaluate(() => inbox.find((x) => x.id.startsWith('upd:')));
      assert(/רמי לוי העלו מחירים חדשים/.test(it.title) && /80 שינויי מחיר/.test(it.body) && /30 הוזלות/.test(it.body), 'ההתראה בפעמון: ' + JSON.stringify(it));
      // מעקבים מהגרסה הקודמת: מעקב אחרי רשת נשאר, מעקב אחרי מוצר יורד
      const mig = await page.evaluate(() => { const m = meData(); m.upd95 = { p: {}, watch: [{ id: 'a', p: { chain: 'SHUFERSAL', place: 'all' }, seen: 5 }, { id: 'b', p: { code: '7290004131074', place: 'city' } }] }; renderStores(); return m.upd95; });
      assert(!mig.watch && mig.follow.length === 1 && mig.follow[0].chain === 'SHUFERSAL', 'המעבר מהמעקבים הישנים: ' + JSON.stringify(mig));
      await page.evaluate(() => { const m = meData(); m.upd95 = { p: {}, follow: [{ id: 'fx', chain: 'RAMI_LEVY', name: 'רמי לוי', place: 'city', city: 'בני ברק', seen: 1, n: 4 }] }; renderStores(); });
      await page.waitForSelector('#u95Out .upd95r');
      // המנהל יכול להסתיר את הכפתור, וכשמחירי השרת כבויים למשתמשים — לא מוצג
      const segs = await page.evaluate(() => { const a = storeSegsOn().includes('upd'); applyConfig('collector', { public: true, stores_off: ['upd'] }); const b = storeSegsOn().includes('upd'); applyConfig('collector', { public: false }); const c = storeSegsOn().includes('upd'); applyConfig('collector', { public: true }); return [a, b, c]; });
      assert(segs[0] && !segs[1] && !segs[2], 'הכפתור: ' + segs);
      await page.evaluate(() => { storesView = 'upd'; renderStores(); }); await page.waitForSelector('#u95Out .upd95r');
    } else {
      await page.evaluate(() => { const m = meData(); m.upd95 = { p: {}, follow: [{ id: 'fx', chain: 'RAMI_LEVY', name: 'רמי לוי', place: 'city', city: 'בני ברק', seen: 1, n: 4 }] }; renderStores(); });
      await page.waitForSelector('#u95Out .upd95r');
    }
    if (narrow) {
      await page.waitForSelector('#u95Board .upd95mv li');
      const out = await page.evaluate(() => { const box = document.querySelector('.upd95brd').getBoundingClientRect();
        return [...document.querySelectorAll('.upd95brd *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < box.left - 1 || r.right > box.right + 1); }).map((e) => e.className + ':' + e.textContent.slice(0, 20)); });
      assert(!out.length, 'בלוח המחירים יש דברים שבורחים מהכרטיס: ' + out.join(' | '));
      assert(/3 סוגים/.test(await page.locator('#u95Out').innerText()), 'מספר הסוגים לא מוצג');
      await page.evaluate(() => document.querySelector('#u95Board').scrollIntoView());
    }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(wide <= 1, 'גלילה הצידה במסך ' + vp.width + ': ' + wide);
    if (process.env.SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: process.env.SHOTS + '/' + shot + '.png', fullPage: false }); }
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  }
});

await test('קטגוריה שבחרתי למוצר חדש נשמרת — גם כשהענן מחזיר את העותק הישן', async () => {
  const { ctx, page, errors } = await newPage();
  const name = 'מוצר בדיקה קטגוריה';
  await page.evaluate((n) => addItem(n, ''), name);
  // העותק שכבר נשלח לענן: עם הקטגוריה שהמערכת ניחשה
  const before = await page.evaluate((n) => { const i = curList().items.find((x) => x.n === n); return { c: i.c, lists: JSON.parse(JSON.stringify(state.lists)) }; }, name);
  await page.waitForSelector('#unkOk', { timeout: 6000 });
  const pick = before.c === 'מוצרי ניקיון' ? 'שתייה' : 'מוצרי ניקיון';
  await page.selectOption('[data-unk] [data-f=cat]', pick);
  await page.click('#unkOk');
  await page.waitForTimeout(200);
  // הענן מחזיר את הרשימה (הד של מה שנשלח לפני הבחירה) — הבחירה לא נדרסת
  const r = await page.evaluate(([n, lists]) => { applyRemote({ lists }); const i = curList().items.find((x) => x.n === n); return { c: i.c, idx: curList().items.indexOf(i), len: curList().items.length }; }, [name, before.lists]);
  assert(r.c === pick, 'הקטגוריה חזרה לניחוש: ' + r.c + ' במקום ' + pick);
  assert(r.idx === r.len - 1, 'המוצר זז ממקומו ברשימה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('👤 מי הוסיף — גם בתצוגת קטגוריות וגם במצב קנייה', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { const l = curList(); l.items.push({ id: 'by1', n: 'חלב', q: '', c: 'מוצרי חלב', e: '🥛', done: false, ts: Date.now(), by: 'רחל' }, { id: 'by2', n: 'לחם', q: '', c: 'לחמים', e: '🍞', done: false, ts: Date.now(), by: myName15() }); save(); render(); });
  const chat = await page.evaluate(() => document.querySelectorAll('#paneList .by15').length);
  await page.evaluate(() => { state.group = true; render(); });
  const grp = await page.evaluate(() => [...document.querySelectorAll('#paneList .it .by15')].map((x) => x.textContent));
  await page.evaluate(() => openShop26());
  const shop = await page.evaluate(() => [...document.querySelectorAll('#shop26 .srow .by15')].map((x) => x.textContent));
  assert(chat === 1, 'בתצוגה הרגילה: ' + chat);
  assert(grp.length === 1 && grp[0].includes('רחל'), 'בתצוגת קטגוריות: ' + JSON.stringify(grp));
  assert(shop.length === 1 && shop[0].includes('רחל'), 'במצב קנייה: ' + JSON.stringify(shop));
  const wide = await page.evaluate(() => { closeShop26(); return document.documentElement.scrollWidth - innerWidth; });
  assert(wide <= 1, 'גלילה הצידה: ' + wide);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🛍️ מצב קנייה מסודר בדיוק כמו תצוגת הקטגוריות ברשימה', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(() => {
    const l = curList(); const t = Date.now();
    [['ירקות', 'עגבניות'], ['מוצרי חלב', 'חלב'], ['בריאות ותרופות', 'אקמול'], ['ירקות', 'מלפפונים'], ['אחר', 'נרות שבת'], ['מוצרי חלב', 'גבינה'], ['לחמים', 'לחם']]
      .forEach(([c, n], k) => l.items.push({ id: 'o' + k, n, q: '', c, e: '🛒', done: false, ts: t + k }));
    save(); state.group = true; render();
    const list = [...document.querySelectorAll('#paneList .grp')].map((g) => [g.querySelector('h3').textContent.replace(/\s*\(\d+\)$/, '').trim(), [...g.querySelectorAll('[data-edititem]')].map((x) => x.textContent.trim())]);
    openShop26();
    const shop = []; document.querySelectorAll('#shop26 .sbody > *').forEach((el) => { if (el.tagName === 'H3') shop.push([el.textContent.trim(), []]); else shop[shop.length - 1][1].push(el.querySelector('.nm').textContent.trim()); });
    closeShop26(); return { list, shop };
  });
  assert(JSON.stringify(r.list) === JSON.stringify(r.shop), 'ברשימה: ' + JSON.stringify(r.list) + ' · במצב קנייה: ' + JSON.stringify(r.shop));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🚧 מצב שיפוצים: סגירה בלחיצה, בדיקה לפני פתיחה, ומסך "בשיפוצים" למי שמחובר', async () => {
  const { ctx, page, errors } = await newPage();
  const now = new Date().toISOString();
  const ev = [{ at: now, kind: 'role_change', n: 0, detail: { what: 'mod@x.com נוסף/ה לצוות (moderator)' } }, { at: now, kind: 'sys_change', n: 1, detail: { what: '/home/ubuntu/.ssh/authorized_keys' } }];
  const D = { 'site_lock:one': { id: 1, locked: false, server_seen: now, auto_tamper: true, auto_new_device: false }, security_events: ev };
  await page.evaluate((D) => { sb = __stub(D); window.__rc = []; const rpc = sb.rpc; sb.rpc = (n, a) => { window.__rc.push([n, a]); return Promise.resolve({ data: 3, error: null }); };
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; window.uiConfirm = async () => true; openBO('lockdown'); }, D);
  await page.waitForTimeout(800);
  let r = await page.evaluate(() => ({ nav: !!document.querySelector('#boNav [data-s="lockdown"]'), txt: document.querySelector('#boMain').textContent, btn: !!document.querySelector('#ldClose') }));
  assert(r.nav && r.btn && r.txt.includes('האתר פתוח') && r.txt.includes('השומר בשרת פעיל') && r.txt.includes('שינוי בהרשאות'), 'מסך מצב שיפוצים (פתוח): ' + r.txt.slice(0, 200));
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 412, height: 2600 }); await page.waitForTimeout(300);
    await page.locator('#ldMain').screenshot({ path: process.env.SHOTS + '/1-טלפון-כפתור-סגירה.png' });
    await page.setViewportSize({ width: 1366, height: 2000 }); await page.waitForTimeout(300);
    await page.locator('#ldMain').screenshot({ path: process.env.SHOTS + '/2-מחשב-כפתור-סגירה.png' });
  }
  await page.evaluate(() => { document.querySelector('#ldWhy').value = 'בדיקה'; document.querySelector('#ldClose').click(); });
  await page.waitForTimeout(400);
  r = await page.evaluate(() => window.__rc);
  assert(r.some((c) => c[0] === 'site_lock_close' && c[1].p_reason === 'בדיקה'), 'הסגירה לא נשלחה: ' + JSON.stringify(r));
  // סגור, והבדיקה מצאה קבצים שהשתנו → נשאר סגור ומראה מה
  D['site_lock:one'] = { id: 1, locked: true, src: 'auto', reason: 'חשד לפריצה: 2 קבצים באתר שונים מ-GitHub', locked_at: now, server_seen: now, auto_tamper: true,
    check_at: now, check_ok: false, check_detail: { problems: ['2 קבצים באתר שונים מ-GitHub'], files: ['site:shopping-list-site/js/006.js', 'site:shopping-list-site/x.php'], commits: ['a1b2c3d yosef: תיקון'] } };
  D.security_events = [{ at: now, kind: 'tamper', n: 2, detail: { why: '2 קבצים שונים מ-GitHub', closed: true } }, { at: now, kind: 'lock', n: 41, detail: { reason: 'חשד לפריצה', by: 'auto' } }].concat(ev);
  await page.evaluate((D) => { const rpc = sb.rpc; sb = __stub(D); sb.rpc = rpc; document.querySelector('#boNav [data-s="lockdown"]').click(); }, D);
  await page.waitForTimeout(800);
  r = await page.evaluate(() => ({ txt: document.querySelector('#boMain').textContent, open: !!document.querySelector('#ldOpen'), force: !!document.querySelector('#ldForce') }));
  assert(r.open && r.force && r.txt.includes('האתר סגור') && r.txt.includes('נסגר אוטומטית') && r.txt.includes('x.php') && r.txt.includes('מה נכנס ל-GitHub'), 'מסך מצב שיפוצים (סגור): ' + r.txt.slice(0, 300));
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 412, height: 2800 }); await page.waitForTimeout(300);
    await page.locator('#ldMain').screenshot({ path: process.env.SHOTS + '/3-טלפון-סגור-ובדיקה-נכשלה.png' });
    await page.setViewportSize({ width: 1366, height: 2200 }); await page.waitForTimeout(300);
    await page.locator('#ldMain').screenshot({ path: process.env.SHOTS + '/4-מחשב-סגור-ובדיקה-נכשלה.png' });
  }
  await page.evaluate(() => document.querySelector('#ldOpen').click()); await page.waitForTimeout(300);
  r = await page.evaluate(() => window.__rc);
  assert(r.some((c) => c[0] === 'site_lock_open' && c[1].p_force === false), 'הבקשה לפתוח לא נשלחה: ' + JSON.stringify(r));
  // משתמש רגיל שהאתר כבר פתוח אצלו: המסד עונה 503 → מסך "בשיפוצים"
  await page.route(/\/rest\/v1\/test-maint$/, (rt) => rt.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'PT503', details: 'maintenance', message: 'האתר בשיפוצים' }) }));
  await page.evaluate(() => { if (typeof closeBO === 'function') closeBO(); return yamFetch('https://ygyfodxfbebnkwdcbjrp.supabase.co/rest/v1/test-maint'); }); await page.waitForTimeout(400);
  r = await page.evaluate(() => { const d = document.querySelector('#yamMaint'); return d && d.textContent; });
  assert(r && r.includes('האתר בשיפוצים'), 'מסך השיפוצים לא הופיע');
  if (process.env.SHOTS) { await page.setViewportSize({ width: 412, height: 800 }); await page.waitForTimeout(200); await page.screenshot({ path: process.env.SHOTS + '/5-טלפון-משתמש-מחובר-רואה-שיפוצים.png' }); }
  // הדף שהשרת מציג לכולם
  const p2 = await ctx.newPage(); const errs2 = []; p2.on('console', (m) => { if (m.type() === 'error') errs2.push(m.text()); });
  await p2.goto(BASE.replace('index.html', 'maintenance.html'));
  assert((await p2.textContent('h1')) === 'האתר בשיפוצים' && !errs2.length, 'דף השיפוצים: ' + errs2.join(' | '));
  if (process.env.SHOTS) {
    await p2.setViewportSize({ width: 412, height: 800 }); await p2.screenshot({ path: process.env.SHOTS + '/6-טלפון-דף-השיפוצים.png' });
    await p2.emulateMedia({ colorScheme: 'dark' }); await p2.screenshot({ path: process.env.SHOTS + '/7-טלפון-דף-השיפוצים-כהה.png' });
    await p2.setViewportSize({ width: 1366, height: 800 }); await p2.emulateMedia({ colorScheme: 'light' }); await p2.screenshot({ path: process.env.SHOTS + '/8-מחשב-דף-השיפוצים.png' });
  }
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔌 לנתק את הפורץ: ניתוק חשבון אחד, שחרור, תהליך צעד-צעד, והמנותק נזרק מהאתר', async () => {
  const { page, errors } = await newPage();
  const now = new Date().toISOString();
  const D = { 'site_lock:one': { id: 1, locked: false, server_seen: now, auto_tamper: true, auto_kick_staff: true, auto_escalate: true },
    security_events: [{ at: now, kind: 'kick', n: 0, detail: { reason: 'כניסה ממכשיר חדש — מוקפא עד שהבעלים יאשר' } }],
    kicked_users: [{ user_id: 'u-mod', at: now, until: null, reason: 'כניסה ממכשיר חדש — מוקפא עד שהבעלים יאשר', auto: true }],
    staff: [{ user_id: 'u-mod', role: 'moderator' }],
    auth_events: [{ user_id: 'u-mod', email: 'mod@x.com', ip: '203.0.113.9', ua: 'Mozilla/5.0 (Windows NT 10.0)', kind: 'login', created_at: now }] };
  await page.evaluate((D) => { sb = __stub(D); window.__rc = []; sb.rpc = (n, a) => { window.__rc.push([n, a]); return Promise.resolve({ data: 'ok', error: null }); };
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; window.uiConfirm = async () => true; openBO('lockdown'); }, D);
  await page.waitForTimeout(800);
  let r = await page.evaluate(() => ({ txt: document.querySelector('#boMain').textContent, k: document.querySelectorAll('[data-ldk]').length, u: document.querySelectorAll('[data-ldu]').length, st: document.querySelectorAll('ol.ldsteps li').length, now: document.querySelectorAll('ol.ldsteps li.now').length }));
  assert(r.k === 1 && r.u === 1 && r.st === 5 && r.now === 1 && r.txt.includes('חשבונות מוקפאים: 1') && r.txt.includes('mod@x.com'), 'כרטיס הניתוק/התהליך: ' + JSON.stringify(r).slice(0, 300));
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 412, height: 3000 }); await page.waitForTimeout(300);
    await page.locator('#ldMain').screenshot({ path: process.env.SHOTS + '/9-טלפון-ניתוק-הפורץ-ותהליך.png' });
    await page.setViewportSize({ width: 1366, height: 2400 }); await page.waitForTimeout(300);
    await page.locator('#ldMain').screenshot({ path: process.env.SHOTS + '/10-מחשב-ניתוק-הפורץ-ותהליך.png' });
  }
  await page.evaluate(() => { document.querySelector('#ldKickEm').value = 'bad@x.com'; document.querySelector('#ldDur').value = '24'; document.querySelector('#ldKick').click(); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('[data-ldu]').click()); await page.waitForTimeout(400);
  r = await page.evaluate(() => window.__rc);
  assert(r.some((c) => c[0] === 'security_kick' && c[1].p_email === 'bad@x.com' && c[1].p_hours === 24) && r.some((c) => c[0] === 'security_unkick' && c[1].p_user === 'u-mod'), 'ניתוק/שחרור לא נשלחו: ' + JSON.stringify(r));
  // מי שנותק ועדיין פתוח אצלו האתר: המסד עונה 401 kicked → נזרק החוצה
  await page.route(/\/rest\/v1\/test-kick$/, (rt) => rt.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'PT401', details: 'kicked', message: 'kicked' }) }));
  await page.evaluate(() => { window.__kicked = 0; window.yamKicked = function () { window.__kicked++; }; return yamFetch('https://ygyfodxfbebnkwdcbjrp.supabase.co/rest/v1/test-kick').then(() => 1); });
  await page.waitForTimeout(300);
  r = await page.evaluate(() => window.__kicked);
  assert(r === 1, 'המנותק לא נזרק מהאתר (yamKicked לא נקרא)');
  assert(!errors.length, errors.join(' | '));
  await page.context().close();
});

await test('🔑 אימות דו-שלבי עם קוד אישי / קוד גיבוי: בכניסה, וקביעה בבק אופיס', async () => {
  const { page, errors } = await newPage();
  await page.evaluate(() => { sb = __stub({}); window.__rc = []; let n = 0;
    sb.rpc = (name, a) => { window.__rc.push([name, a]);
      const R = { mfa_alt_status: { allowed: true, pin: true, backups_left: 3, ok: false }, mfa_global_off: false,
        mfa_alt_set_pin: 'set', mfa_alt_backup_new: ['A1B2C-3D4E5', 'F6A7B-8C9D0', 'AAAAA-BBBBB', 'CCCCC-DDDDD', 'EEEEE-FFFFF', '11111-22222', '33333-44444', '55555-66666', '77777-88888', '99999-00000'] };
      if (name === 'mfa_alt_verify') return Promise.resolve({ data: ++n === 1 ? 'wrong' : 'ok', error: null });
      return Promise.resolve({ data: R[name], error: null }); };
    sb.auth.mfa = { getAuthenticatorAssuranceLevel: () => Promise.resolve({ data: { currentLevel: 'aal1', nextLevel: 'aal2' } }), listFactors: () => Promise.resolve({ data: { totp: [{ id: 'f1', status: 'verified' }], all: [] } }) };
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; window.uiConfirm = async () => true;
    mfaSkip = false; window.__gate = mfaGate().then(() => 'done'); });
  await page.waitForSelector('#mfaAsk [data-mfakind]');
  let r = await page.evaluate(() => ({ owner: isOwner(), num: document.querySelector('#mfaCode').getAttribute('inputmode') }));
  assert(!r.owner && r.num === 'numeric', 'לפני הקוד: בלי הרשאות, ושדה של 6 ספרות: ' + JSON.stringify(r));
  await page.click('#mfaAsk [data-mfakind]');
  r = await page.evaluate(() => ({ type: document.querySelector('#mfaCode').type, txt: document.querySelector('#mfaAsk').textContent }));
  assert(r.type === 'password' && r.txt.includes('הקוד האישי'), 'מעבר לקוד אישי: ' + JSON.stringify(r));
  if (process.env.SHOTS) { await page.setViewportSize({ width: 412, height: 700 }); await page.screenshot({ path: process.env.SHOTS + '/1-טלפון-כניסה-עם-קוד-אישי.png' }); }
  await page.fill('#mfaCode', 'wrong-one'); await page.click('#mfaAsk [data-mfaok]');
  await page.waitForFunction(() => document.querySelector('#mfaAsk') && document.querySelector('#mfaAsk').textContent.includes('ננעל לשעה'));
  await page.fill('#mfaCode', 'my-secret-77'); await page.click('#mfaAsk [data-mfaok]');
  r = await page.evaluate(async () => ({ g: await window.__gate, pend: mfaPending, owner: isOwner(), calls: window.__rc.filter((c) => c[0] === 'mfa_alt_verify').map((c) => c[1].p_code) }));
  assert(r.g === 'done' && !r.pend && r.owner && r.calls.join() === 'wrong-one,my-secret-77', 'אחרי קוד נכון: ' + JSON.stringify(r));
  // בבק אופיס ← 🔐 אימות דו-שלבי
  await page.evaluate(() => { sb.rpc = ((o) => (name, a) => name === 'mfa_alt_status' ? Promise.resolve({ data: { allowed: true, pin: false, backups_left: 0, ok: true }, error: null }) : o(name, a))(sb.rpc);
    sb.auth.mfa.listFactors = () => Promise.resolve({ data: { totp: [{ id: 'f1', status: 'verified' }], all: [] } }); sb.rpc.mfa_staff_status = 1; openBO('mfa'); });
  await page.waitForSelector('#mfaAlt [data-mfapin]');
  await page.fill('#mfaPin1', 'abc'); await page.fill('#mfaPin2', 'abc'); await page.click('[data-mfapin]');
  r = await page.evaluate(() => window.__rc.filter((c) => c[0] === 'mfa_alt_set_pin').length);
  assert(r === 0, 'קוד קצר מדי נשלח');
  await page.fill('#mfaPin1', 'my-secret-77'); await page.fill('#mfaPin2', 'my-secret-77'); await page.click('[data-mfapin]'); await page.waitForTimeout(300);
  await page.click('[data-mfabk]'); await page.waitForSelector('#mfaBkOut pre');
  r = await page.evaluate(() => ({ pin: window.__rc.filter((c) => c[0] === 'mfa_alt_set_pin').map((c) => c[1].p_pin), codes: document.querySelector('#mfaBkOut pre').textContent.split('\n').length }));
  assert(r.pin.join() === 'my-secret-77' && r.codes === 10, 'קביעת קוד / קודי גיבוי: ' + JSON.stringify(r));
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 412, height: 1600 }); await page.waitForTimeout(200); await page.locator('#mfaAlt').screenshot({ path: process.env.SHOTS + '/2-טלפון-בק-אופיס-קוד-אישי.png' });
    await page.setViewportSize({ width: 1366, height: 1200 }); await page.waitForTimeout(200); await page.locator('#mfaAlt').screenshot({ path: process.env.SHOTS + '/3-מחשב-בק-אופיס-קוד-אישי.png' });
  }
  assert(!errors.length, errors.join(' | '));
  await page.context().close();
});

await test('🪄 אשף הגדרה בפתיחה הראשונה: פשוט/מלא, כהה, יאמי למעלה, ובסוף סיור', async () => {
  const { ctx, page, errors } = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S901B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 YamShoppingApp/2.3' });
  await page.evaluate(() => { document.querySelectorAll('.qp15.open').forEach((e) => e.remove()); openSetup98(); });
  assert(await page.locator('#setup98 img[src*="setup98/simple"]').count(), 'אין צילום מסך');
  await page.click('#setup98 [data-s98=full]');
  assert(JSON.parse(await page.evaluate(() => localStorage.getItem('yam_view97'))).m === 'full', 'מלא לא נשמר');
  await page.click('#setup98 [data-n98]'); await page.click('#setup98 [data-s98=dark]');
  assert(await page.evaluate(() => document.body.classList.contains('dark')), 'מצב כהה לא הופעל');
  await page.click('#setup98 [data-n98]'); await page.click('#setup98 [data-s98=top]');
  assert(await page.locator('#btnYami97').isVisible(), 'יאמי לא עבר לשורה העליונה');
  await page.click('#setup98 [data-n98]'); await page.click('#setup98 [data-s98=small]');
  assert(await page.evaluate(() => document.documentElement.classList.contains('sz66-s')), 'גודל לא הוחל');
  await page.click('#setup98 [data-n98]'); await page.click('#setup98 [data-tour98]');
  assert(await page.locator('#tour165').isVisible(), 'הסיור לא נפתח בסוף');
  for (const f of ['simple', 'full', 'dark', 'yamibot', 'yamitop', 'simple-pc', 'full-pc', 'dark-pc']) assert(fs.existsSync(path.join(ROOT, 'screenshots/setup98', f + '.webp')), 'חסר צילום ' + f);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🚪 מבקרים: אורח שרק הגיע לעמוד הכניסה מסומן אחרת ממי שנכנס לאתר בלי חשבון', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'he-IL' });
  await ctx.route(/supabase\.(co|js)|fonts\.(googleapis|gstatic)|\/api\/prices\//, (r) => r.abort());
  await ctx.addInitScript(() => { window.__fakeSb = true; window.__vp = []; });
  await ctx.addInitScript(STUB);
  await ctx.addInitScript(() => { Object.defineProperty(window, 'supabase', { configurable: true, get() { return { createClient: () => { const c = window.__stub({}); const r = c.rpc; c.rpc = (n, a) => { if (n === 'visit_ping') window.__vp.push(a.p_device); return r(n, a); }; return c; } }; } }); });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE); await page.waitForTimeout(6000);
  let vp = await page.evaluate(() => window.__vp);
  assert(vp.length === 1 && / ·\(L\)$/.test(vp[0]), 'עמוד כניסה לא סומן: ' + JSON.stringify(vp));
  await page.click('#btnGuest'); await page.waitForTimeout(3200);
  vp = await page.evaluate(() => window.__vp);
  assert(vp.length === 2 && / ·\(G\)$/.test(vp[1]), 'כניסה כאורח לא נרשמה: ' + JSON.stringify(vp));
  const a = await page.evaluate((d) => window.anon41(d), vp[0]);
  assert(a.st === 'L' && !/\(L\)/.test(a.dev) && a.dev.length > 3, 'הסימון לא מתפרש: ' + JSON.stringify(a));
  // בבק אופיס ← מבקרים: שלוש שורות — עמוד כניסה בלבד, אורח שנכנס, ומשתמש רשום
  const now = Date.now(), iso = (m) => new Date(now - m * 60000).toISOString();
  const D = { 'rpc:staff_visits': [
    { kind: 'visit', at: iso(2), user_id: null, src: 'whatsapp', landing: 'https://yamshopping.com/', referrer: '', device: 'אתר · טלפון · Android · Chrome ·(L)' },
    { kind: 'visit', at: iso(9), user_id: null, src: 'google', landing: 'https://yamshopping.com/', referrer: 'https://www.google.com/', device: 'אתר · טלפון · iOS · Safari ·(G)' },
    { kind: 'visit', at: iso(20), user_id: 'u1', name: 'משתמש לדוגמה', src: 'direct', landing: 'https://yamshopping.com/', referrer: '', device: 'אפליקציה APK · טלפון · Android' }] };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; state.user = { id: 'me', name: 'מנהל', email: 'owner@x.com' }; openBO('guests'); }, D);
  await page.waitForSelector('#vis41b table', { timeout: 8000 });
  const tx = await page.locator('#vis41b').textContent();
  assert(tx.includes('הגיע/ה לעמוד הכניסה ולא נכנס/ה לאתר') && tx.includes('נכנס/ה לאתר בלי חשבון') && !tx.includes('(L)') && !tx.includes('(G)'), 'התוויות בבק אופיס לא נכונות');
  if (process.env.SHOTS) await page.locator('#vis41').screenshot({ path: process.env.SHOTS + '/מבקרים-עמוד-כניסה-מול-כניסה-לאתר.png' });
  assert(!errors.length, errors.join(' | ')); await ctx.close();
});

await test('📲 כניסה ראשונה מטלפון אנדרואיד: להוריד את האפליקציה (מומלץ) או להמשיך באתר — פעם אחת בלבד', async () => {
  const AND = 'Mozilla/5.0 (Linux; Android 14; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const fresh = async (ua, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, locale: 'he-IL', userAgent: ua, colorScheme: opts.dark ? 'dark' : 'light' });
    await ctx.route(/supabase\.(co|js)|fonts\.(googleapis|gstatic)|\/api\/prices\//, (r) => r.abort());
    await ctx.addInitScript(() => { window.__fakeSb = true; });
    await ctx.addInitScript(STUB);
    await ctx.addInitScript(() => { Object.defineProperty(window, 'supabase', { configurable: true, get() { return { createClient: () => window.__stub({}) }; } }); });
    if (opts.init) await ctx.addInitScript(opts.init);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    return { ctx, page, errors };
  };
  // אנדרואיד, פעם ראשונה: השאלה מופיעה מעל מסך הכניסה
  let { ctx, page, errors } = await fresh(AND);
  await page.goto(BASE); await page.waitForSelector('#app105', { timeout: 6000 });
  assert(await page.locator('#app105 [data-go105]').textContent().then((t) => t.includes('מומלץ')), 'אין כפתור הורדה מומלץ');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/1-אנדרואיד-שאלה-בכניסה.png' });
  await page.click('#app105 [data-go105]'); await page.waitForTimeout(500);
  assert(await page.locator('#v8Sheet.open #apkDl53').isVisible(), 'חלון ההורדה לא נפתח');
  assert(await page.evaluate(() => localStorage.getItem('yam_app105')) === 'app', 'הבחירה לא נשמרה');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/2-אנדרואיד-חלון-ההורדה.png' });
  await page.reload(); await page.waitForTimeout(1800);
  assert(!(await page.locator('#app105').count()), 'השאלה הופיעה שוב אחרי רענון');
  assert(!errors.length, errors.join(' | ')); await ctx.close();
  // "להמשיך באתר" — נסגר ולא חוזר, ומסך הכניסה נשאר
  ({ ctx, page, errors } = await fresh(AND, { dark: true }));
  await page.goto(BASE); await page.waitForSelector('#app105', { timeout: 6000 });
  if (process.env.SHOTS) { await page.evaluate(() => document.body.classList.add('dark')); await page.screenshot({ path: process.env.SHOTS + '/4-אנדרואיד-מצב-כהה.png' }); }
  await page.click('#app105 .a105 > [data-x165]'); await page.waitForTimeout(300);
  assert(!(await page.locator('#app105').count()) && await page.evaluate(() => localStorage.getItem('yam_app105')) === 'site', 'להמשיך באתר לא עבד');
  assert(await page.evaluate(() => document.querySelector('#login').classList.contains('open')), 'מסך הכניסה לא נשאר אחרי "להמשיך באתר"');
  await ctx.close();
  // לא מוצג: באייפון (אין לנו אפליקציה לאייפון), בתוך האפליקציה, במחשב, למי שכבר השתמש, ובקישור עם מטרה (#join)
  for (const [ua, url, init, why] of [
    [IOS, BASE, null, 'באייפון'],
    [AND + ' YamShoppingApp/2.3', BASE, null, 'בתוך האפליקציה'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', BASE, null, 'במחשב'],
    [AND, BASE, () => { if (!localStorage.getItem('yamh_prefs')) localStorage.setItem('yamh_prefs', '{}'); }, 'למשתמש ותיק'],
    [AND, BASE + '#join-' + 'a'.repeat(32), null, 'בקישור הצטרפות']]) {
    ({ ctx, page, errors } = await fresh(ua, { init }));
    await page.goto(url); await page.waitForTimeout(1800);
    assert(!(await page.locator('#app105').count()), 'השאלה הופיעה ' + why);
    await ctx.close();
  }
});

await test('📱 מסכי האבטחה בבק אופיס לא גולשים הצידה בטלפון (נתיב ארוך, IPv6, מייל ארוך)', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 360, height: 780 } });
  const ago = (m) => new Date(Date.now() - m * 60e3).toISOString();
  const v6 = '2001:0db8:85a3:0000:0000:8a2e:0370:7334', geo = { city: 'Sheung Wan', country: 'Hong Kong', country_code: 'HK', org: 'TC DATACENTER LIMITED', hosting: true };
  const D = {
    security_events: [{ id: 1, at: ago(5), kind: 'probe', ip: '45.138.12.43', detail: { path: '/index.php?n=none&offset=0&option=com_acym&perCalls=1&task=loadEmailsAndSendThemNx-zDHub', min: 1440, geo, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)' } }],
    'site_config:one': { value: { blocked: [{ ip: v6, note: 'אוטומטי: ניחוש סיסמאות SSH — 4 פעמים בשבוע', at: ago(60) }] } },
    auth_events: [{ kind: 'login_fail', email: 'someone.with.a.very.long.email.address@example-domain.co.il', ip: v6, ua: 'Mozilla/5.0 (Linux; Android 14)', created_at: ago(3) }],
    scrape_watch: [{ day: new Date().toISOString().slice(0, 10), ip: v6, n: 900, site: 0, stores: 1, queries: 1, cities: 1, score: 3, reasons: ['bot'], geo, accounts: [] }],
  };
  await page.evaluate((D) => { sb = __stub(D); authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; }, D);
  for (const s of ['shield', 'security', 'scrapers']) {
    await page.evaluate((s) => openBO(s), s); await page.waitForTimeout(800);
    const w = await page.evaluate(() => { const b = document.querySelector('#bo'); return b.scrollWidth - b.clientWidth; });
    assert(w <= 1, s + ': המסך גולש הצידה ב-' + w + 'px');
  }
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('💡 הצעות "כנראה נגמר": שקיות/פיקדון לא מוצעים, לא חוזרים בכל ריענון, "לא" מרחיק, מחיקה לצמיתות ו"כל X"; 🔔 "נקרא" עובר בין מכשירים', async () => {
  const { ctx, page, errors } = await newPage();
  const r = await page.evaluate(async () => {
    state.user = { name: 'בודק', email: '', id: 'u1' };
    const D = 864e5, now = Date.now(), trip = (d, items) => ({ ts: now - d * D, store: 'רמי לוי', listName: 'x', items: items.map((n) => ({ n })) });
    state.history = [trip(1, ['שקית גופיה רמי לוי']), trip(8, ['חלב', 'שקית גופיה רמי לוי', 'פיקדון בקבוק', 'שקיות אשפה']), trip(15, ['חלב', 'שקית גופיה רמי לוי', 'פיקדון בקבוק', 'שקיות אשפה']), trip(22, ['חלב', 'שקיות אשפה'])];
    state.lists[0].items = []; state.sg98 = {};
    const o = {};
    o.np = ['שקית גופיה שופרסל', 'שקיות', 'פיקדון בקבוק', 'דמי משלוח', 'הנחת מועדון'].every(notProduct98) && !['שקיות אשפה', 'שקיות הקפאה', 'חלב'].some(notProduct98);
    o.due1 = dueItems(true).map((p) => p.n);
    sg98Seen(o.due1); o.due2 = dueItems(true).map((p) => p.n); o.ask = dueItems().map((p) => p.n);
    sg98No(['חלב']); state.sg98.seen = {}; o.afterNo = dueItems(true).map((p) => p.n);
    sg98Set('חלב', { f: 1 }); o.forever = dueItems().map((p) => p.n);
    sg98Set('חלב', { every: 30 }); o.every30 = dueItems().map((p) => p.n);
    sg98Set('חלב', null); state.sg98.no = {};
    // 🔔 נקרא
    inbox = []; notify('t:1', 'deal', 'בדיקה', 'x', 'list'); inbox[0].read = true; saveInbox();
    o.noted = !!(state.nrd98.u1 && state.nrd98.u1['t:1']);
    inbox = []; seen16.delete('t:1'); /* כמו במכשיר אחר */ notify('t:1', 'deal', 'בדיקה', 'x', 'list'); o.cameRead = inbox[0].read === true;
    notify('t:2', 'deal', 'עוד', 'x', 'list'); extraMerge98({ nrd98: { u1: { 't:2': Date.now() } } }); o.remote = inbox.find((x) => x.id === 't:2').read === true;
    // 🗑️ מחיקה במכשיר אחר
    notify('t:3', 'deal', 'למחוק', 'x', 'list'); extraMerge98({ nrd98: { u1: { '~t:3': Date.now() } } }); o.gone = !inbox.some((x) => x.id === 't:3');
    seen16.delete('t:3'); o.noBack = notify('t:3', 'deal', 'למחוק', 'x', 'list') === false;
    // 🥛 קנו יותר מהרגיל — יספיק ליותר זמן
    state.history = [{ ts: now - 8 * D, items: [{ n: 'קפה', q: '3' }] }, { ts: now - 15 * D, items: [{ n: 'קפה', q: '1' }] }, { ts: now - 22 * D, items: [{ n: 'קפה', q: '1' }] }];
    o.qty = !dueItems().some((p) => p.n === 'קפה');
    // הצעה בפעמון שלא נפתח — לא נספרת כ"התעלמות"
    state.sg98 = {}; sg98Seen(['קפה'], false); o.unseen = state.sg98.seen['קפה'].c === 0 && state.sg98.seen['קפה'].w === 1; sg98Shown(['קפה']); o.shown = state.sg98.seen['קפה'].c === 1;
    return o;
  });
  assert(r.gone && r.noBack, '🗑️ מחיקה לא עברה בין מכשירים');
  assert(r.qty, 'כמות גדולה לא האריכה את הזמן');
  assert(r.unseen && r.shown, 'ספירת הצעה שלא נראתה');
  assert(r.np, 'זיהוי שורות שאינן מוצר');
  assert(r.due1.includes('חלב') && r.due1.includes('שקיות אשפה') && !r.due1.some((n) => /גופיה|פיקדון/.test(n)), 'מה שכנראה נגמר: ' + r.due1);
  assert(!r.due2.length, 'אחרי שהוצע — לא חוזר מיד: ' + r.due2);
  assert(r.ask.includes('חלב'), 'כשהמשתמש מבקש — מראים');
  assert(!r.afterNo.includes('חלב'), '"לא" מכפיל את המרווח');
  assert(!r.forever.includes('חלב'), 'נמחק לצמיתות');
  assert(!r.every30.includes('חלב'), 'כל 30 יום — עוד לא הגיע הזמן');
  assert(r.noted && r.cameRead && r.remote, '🔔 נקרא: ' + JSON.stringify(r));
  // החלון: מחיקה לצמיתות שואלת קודם
  await page.evaluate(() => openSugg98(['חלב', 'שקיות אשפה']));
  await page.waitForTimeout(300);
  await page.click('#v8SheetBody [data-n98="חלב"] [data-del98]');
  await page.waitForTimeout(300);
  const ask = await page.evaluate(() => document.body.innerText.includes('בטוח למחוק לצמיתות'));
  assert(ask, 'אין שאלת אישור');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const f = await page.evaluate(() => !!(state.sg98.m['חלב'] && state.sg98.m['חלב'].f));
  assert(f, 'לא נמחק אחרי אישור');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('✉️ מייל היכרות: כתובת אחת, בחירת שולח, חובה לסמן הסכמה', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1280, height: 900 } });
  await page.evaluate(() => { sb = __stub({ email_sends: [{ email: 'a@b.co', sent_at: '2026-12-08T09:00:00Z', status: 'sent', opened_at: '2026-12-08T10:00:00Z', consent: 'asked', test: false }], email_campaigns: [{ id: 'c1', note: 'intro' }] });
    window.__calls = []; sb.functions.invoke = (n, o) => { __calls.push(o.body); return Promise.resolve({ data: o.body.intro ? { ok: true, to: o.body.intro.to, from: o.body.intro.from_email } : { ok: true }, error: null }); };
    authUser = { id: 'me', email: 'owner@x.com', email_confirmed_at: 'x', app_metadata: { yam_owner: true } }; openBO('mail'); });
  await page.waitForTimeout(900);
  assert(!(await page.$eval('#boMain', (e) => e.textContent)).includes('intro'), 'מייל ההיכרות מופיע ברשימת המיילים השבועיים');
  await page.click('#boMain [data-intro]'); await page.waitForTimeout(500);
  const txt = await page.$eval('#boMain', (e) => e.textContent);
  assert(txt.includes('סעיף 30א') && txt.includes('a@b.co') && txt.includes('👀 נפתח'), 'המסך של מייל ההיכרות חסר: ' + txt.slice(0, 200));
  await page.fill('#inTo', 'friend@example.com');
  await page.click('#inSend'); await page.waitForTimeout(300);
  assert(!(await page.evaluate(() => __calls.some((b) => b.intro))), 'נשלח בלי לסמן הסכמה');
  assert(await page.$('#inConsent option[value="biz"]'), 'אין אפשרות פנייה חד־פעמית לעסק');
  await page.selectOption('#inConsent', 'asked');
  await page.selectOption('#inFrom', 'other'); await page.fill('#inLocal', 'office'); await page.fill('#inFromName', 'צוות רשימת קניות');
  await page.click('#inSend'); await page.waitForTimeout(300);
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  const sent = await page.evaluate(() => __calls.find((b) => b.intro));
  assert(sent && sent.intro.to === 'friend@example.com' && sent.intro.from_email === 'office@yamshopping.com' && sent.intro.consent === 'asked' && !sent.intro.test, 'השליחה: ' + JSON.stringify(sent));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('📍 מבצעים בסניפים הקרובים: כתובת שנבחרה גוברת על מיקום שגוי, והמעקב לא נשאר על סניפים רחוקים', async () => {
  // הטלפון "חושב" שהוא באריאל (מיקום משוער מהרשת), אבל הכתובת באזור האישי בירושלים
  const JLM = { lat: 31.7857, lng: 35.1967 }, ARIEL = { lat: 32.1046, lng: 35.1745 }, BB = { lat: 32.0849, lng: 34.8352 };
  const asked = [];
  const near = (lat) => lat > 32.09 ? 'ariel' : lat > 32 ? 'bb' : 'jlm';
  const STORES = {
    jlm: [{ store: 'j:1', chain: 'RAMI', chain_name: 'רמי לוי', name: 'גבעת שאול', address: 'כנפי נשרים 5', city: 'ירושלים', km: 0.8, lat: 31.789, lng: 35.19 },
      { store: 'j:2', chain: 'YOCH', chain_name: 'יוחננוף', name: 'תלפיות', address: 'האומן 15', city: 'ירושלים', km: 3.1, lat: 31.75, lng: 35.21 }],
    ariel: [{ store: 'a:1', chain: 'RAMI', chain_name: 'רמי לוי', name: 'אריאל', address: 'הבנאי 6', city: 'אריאל', km: 0.5, lat: 32.10, lng: 35.17 }],
    bb: [{ store: 'b:1', chain: 'SHUF', chain_name: 'שופרסל', name: 'בני ברק', address: 'ז׳בוטינסקי 80', city: 'בני ברק', km: 0.4, lat: 32.08, lng: 34.83 }] };
  const ALL = Object.values(STORES).flat();
  const priceApi = (r) => { const u = new URL(r.request().url()); const p = u.pathname.replace('/api/prices', ''); asked.push(p + '?' + decodeURIComponent(u.searchParams.toString()));
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (p === '/stores') return json(STORES[near(+u.searchParams.get('lat'))]);
    if (p === '/deals') return json({ stores: (u.searchParams.get('stores') || '').split(',').map((k) => ({ store: ALL.find((x) => x.store === k), deals: [{ code: '1' + k, name: 'במבה 80 גרם', regular: 5.9, deal_price: 3.9, pct: 34, text: 'במבה 80 גרם ב-3.90' }] })) });
    return json({ items: [], missing: [], stores: [] }); };
  const { ctx, page, errors } = await newPage({ priceApi, scale: process.env.SHOTS ? 2 : 1 });
  await ctx.route(/nominatim\.openstreetmap\.org/, (r) => { const q = new URL(r.request().url()).searchParams.get('q') || '';
    const g = q.includes('בני ברק') ? BB : JLM; r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ lat: String(g.lat), lon: String(g.lng) }]) }); });
  const shot = async (name) => { if (!process.env.SHOTS) return; await page.waitForTimeout(400); await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); };
  await page.evaluate(([A, J]) => {
    state.me = Object.assign(state.me || {}, { address: { street: 'יפו 100', city: 'ירושלים' } }); delete state.nearMode; delete state.ndHome;
    state.geo = { lat: A.lat, lng: A.lng, acc: 6000, city: 'אריאל', ts: Date.now(), src: 'gps' }; state.geoCity = 'אריאל';
    // מעקב ישן: נשמר כשהשרת עוד חשב שסניפי אריאל נמצאים בירושלים
    state.dealWatch = { on: true, stores: [{ k: 'a:1', c: 'רמי לוי', n: 'אריאל', a: 'הבנאי 6, אריאל' }], what: 'all', words: '', g: { lat: J.lat, lng: J.lng, label: 'יפו 100, ירושלים' }, seen: {}, base: true, at: Date.now() };
    save(); }, [ARIEL, JLM]);
  assert(await page.evaluate(() => myCity()) === 'ירושלים', 'העיר של יאמי לפי המיקום המשוער ולא לפי הכתובת: ' + await page.evaluate(() => myCity()));
  await page.evaluate(() => setTab('neardeals')); await page.waitForSelector('#ndBox #ndDeals .rank', { timeout: 8000 });
  let head = await page.$eval('#ndBox .ndh', (e) => e.textContent);
  assert(head.includes('יפו 100, ירושלים'), 'מסך המבצעים לא לפי הכתובת שנשמרה: ' + head);
  assert(asked.some((a) => a.startsWith('/stores?') && a.includes('lat=31.78')) && !asked.some((a) => a.startsWith('/stores?') && a.includes('lat=32.10')), 'נשאל השרת לפי המיקום השגוי: ' + asked.join(' | '));
  assert(await page.$('#ndBox #ndMore'), 'אין כפתור לשנות מיקום');
  await shot('1-מבצעים-לפי-הכתובת-שלי');
  // המעקב: סניף אריאל לא מסומן, הקרובים בירושלים כן, ויש הסבר
  await page.click('#ndBox .ndh [data-dwopen]'); await page.waitForSelector('#dwSave');
  const st = await page.$$eval('[data-dwst]', (b) => b.map((x) => [x.dataset.dwst, x.checked, x.closest('label').textContent]));
  assert(st.find((x) => x[0] === 'a:1') && !st.find((x) => x[0] === 'a:1')[1] && st.find((x) => x[0] === 'a:1')[2].includes('לא ליד'), 'סניף אריאל עדיין מסומן במעקב: ' + JSON.stringify(st));
  assert(st.find((x) => x[0] === 'j:1')[1] && st.find((x) => x[0] === 'j:2')[1], 'הסניפים בירושלים לא סומנו: ' + JSON.stringify(st));
  const sheet = await page.$eval('.sheet', (e) => e.textContent).catch(() => page.evaluate(() => document.body.textContent));
  assert(sheet.includes('לא נמצאים ליד המיקום הזה') && sheet.includes('יפו 100'), 'אין הסבר על הסניפים הרחוקים');
  await shot('2-מעקב-מבצעים-בלי-סניפי-אריאל');
  await page.click('#dwSave'); await page.waitForTimeout(500);
  const w = await page.evaluate(() => state.dealWatch);
  assert(w.on && w.stores.map((s) => s.k).sort().join() === 'j:1,j:2', 'נשמר מעקב על: ' + JSON.stringify(w.stores));
  // כתובת אחרת: המסך והמעקב עוברים אליה מיד
  await page.click('#ndBox #ndMore'); await page.waitForSelector('[data-nm="type"]');
  await page.click('[data-nm="type"]'); await page.fill('#nmAddr', 'רבי עקיבא 50, בני ברק'); await page.click('#nmGo');
  await page.waitForFunction(() => { const h = document.querySelector('#ndBox .ndh'); return h && h.textContent.includes('רבי עקיבא 50'); }, null, { timeout: 8000 });
  await page.evaluate(() => closeSheet()); await page.waitForSelector('#ndBox #ndDeals .rank', { timeout: 8000 });
  assert((await page.$eval('#ndBox', (e) => e.textContent)).includes('שופרסל'), 'מסך המבצעים לא עבר לכתובת שהוקלדה');
  await page.click('#ndBox .ndh [data-dwopen]'); await page.waitForSelector('#dwSave');
  const st2 = await page.$$eval('[data-dwst]', (b) => b.map((x) => [x.dataset.dwst, x.checked]));
  assert(st2.find((x) => x[0] === 'b:1')[1] && !st2.find((x) => x[0] === 'j:1')[1], 'המעקב לא עבר לכתובת שהוקלדה: ' + JSON.stringify(st2));
  await page.evaluate(() => closeSheet());
  // "איפה שאני" עם מיקום לא מדויק: אזהרה והצעה לבחור כתובת
  await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: ARIEL.lat, longitude: ARIEL.lng, accuracy: 6000 });
  await page.click('#ndBox #ndMore'); await page.waitForSelector('[data-nm="gps"]'); await page.click('[data-nm="gps"]');
  await page.waitForFunction(() => document.querySelector('#nmBody') && document.querySelector('#nmBody').textContent.includes('לא מדויק'), null, { timeout: 15000 });
  await shot('3-מיקום-לא-מדויק-הצעה-לתקן');
  await page.click('[data-nm="home"]'); await page.waitForFunction(() => document.querySelector('#ndBox .ndh').textContent.includes('יפו 100'), null, { timeout: 8000 });
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('♿ כפתור הנגישות הצף נגרר בטלפון (העיצוב החדש לא מקבע אותו), נשמר, וחוזר למקום מחלון הנגישות', async () => {
  const { ctx, page, errors } = await newPage();
  const box = async () => page.evaluate(() => { const r = document.querySelector('#a11yFab').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; });
  const a = await box();
  await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down(); await page.mouse.move(a.x - 120, a.y - 200, { steps: 8 }); await page.mouse.up();
  const b = await box();
  assert(Math.abs(b.x - a.x) > 80 && Math.abs(b.y - a.y) > 120, 'הכפתור לא זז: ' + JSON.stringify([a, b]));
  await page.reload(); await page.waitForTimeout(1500);
  const c = await box();
  assert(Math.abs(c.x - b.x) < 6 && Math.abs(c.y - b.y) < 6, 'המיקום לא נשמר: ' + JSON.stringify([b, c]));
  await page.evaluate(() => openA11y()); await page.waitForTimeout(300);
  await page.click('[data-a11yfab]');
  const d = await box();
  assert(Math.abs(d.x - a.x) < 6 && Math.abs(d.y - a.y) < 6, 'לא חזר למקום: ' + JSON.stringify([a, d]));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🔌 התקנה בכבל בתוך האתר: נפתח מההגדרות בלי דף חיצוני, הסבר שלנו לפני חלון הדפדפן, ומסך עזרה כשלא נבחר טלפון', async () => {
  const { ctx, page, errors } = await newPage({ viewport: { width: 1366, height: 860 }, init: () => {
    window.__req = 0; Object.defineProperty(navigator, 'usb', { value: { getDevices: async () => [], requestDevice: async () => { window.__req++; const e = new Error('No device selected.'); e.name = 'NotFoundError'; throw e; }, addEventListener() {} } }); } });
  const pages = []; ctx.on('page', (p) => pages.push(p));
  await page.click('#btnMenu'); await page.waitForTimeout(300); await page.click('[data-r2s="usb"]');
  await page.waitForSelector('#usb101.open [data-u1v="start"]:not([hidden])', { timeout: 8000 });
  assert(!pages.length && !/usb-update/.test(page.url()), 'נפתח דף חיצוני');
  assert(await page.isChecked('#usb101 input[name="u1app"][value="reg"]'), 'האפליקציה הרגילה לא נבחרה');
  assert(await page.isDisabled('#u1Conn'), 'אפשר להתחבר בלי אישור');
  await page.check('#u1Agree'); await page.click('#u1Conn'); await page.waitForSelector('#usb101 [data-u1v="pre"]:not([hidden])');
  assert(await page.evaluate(() => window.__req === 0), 'חלון הדפדפן נפתח לפני ההסבר שלנו');
  await page.click('#usb101 [data-u1v="pre"] [data-u1back]'); await page.waitForSelector('#usb101 [data-u1v="start"]:not([hidden])');
  assert(await page.evaluate(() => window.__req === 0), 'חזרה פתחה את חלון הדפדפן');
  await page.click('#u1Conn'); await page.click('#u1PreGo'); await page.waitForSelector('#usb101 [data-u1v="help"]:not([hidden])');
  assert(await page.evaluate(() => window.__req === 1), 'אחרי "המשך" חלון הדפדפן לא נפתח');
  await page.click('#u1Retry'); await page.waitForTimeout(300);
  assert(await page.evaluate(() => window.__req === 2), '"לנסות שוב" לא פתח שוב את חלון הדפדפן');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  assert(await page.evaluate(() => !document.querySelector('#usb101').classList.contains('open')), 'Esc לא סגר');
  // קישור ישיר / הכתובת הישנה: האופליין נבחרת, והאישור נזכר מהפעם הקודמת
  await page.goto(BASE + '#usb-offline'); await page.waitForSelector('#usb101.open', { timeout: 8000 });
  assert(await page.isChecked('#usb101 input[name="u1app"][value="off"]'), '#usb-offline לא בחר את האפליקציה האופליין');
  assert(await page.isChecked('#u1Agree'), 'האישור לא נזכר');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('🆕 תווית "חדש": מופיעה בהגדרות (גם למשתמש חדש), נקודה על ⚙️, ונעלמת אחרי לחיצה אחת — גם אחרי טעינה מחדש', async () => {
  const { ctx, page, errors } = await newPage({ init: () => { if (!sessionStorage.getItem('nw')) { sessionStorage.setItem('nw', '1'); localStorage.removeItem('yamh_prefs'); } } });
  assert(await page.locator('#btnMenu .nw100d').count() === 1, 'אין נקודה על כפתור ההגדרות');
  await page.click('#btnMenu'); await page.waitForTimeout(500);
  assert(await page.locator('[data-r2s="sugg"] .nw100').count() === 1, 'אין "חדש" על ההצעות של יאמי');
  await page.click('[data-r2s="sugg"]'); await page.waitForTimeout(400);
  assert(await page.evaluate(() => prefs.nw100.s.includes('sugg98')), 'הלחיצה לא נשמרה');
  await page.reload(); await page.waitForTimeout(2000); await page.click('#btnMenu'); await page.waitForTimeout(500);
  assert(await page.locator('[data-r2s="sugg"] .nw100').count() === 0, 'התווית חזרה אחרי טעינה');
  assert(await page.locator('[data-v97open] .nw100').count() === 1, 'תווית אחרת נעלמה בלי לחיצה');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('↩️ "חזור" בהגדרות חוזר צעד אחד: מסך מההגדרות → ההגדרות → הרשימה (באפליקציה ובדפדפן)', async () => {
  const st = (page) => page.evaluate(() => ({ menu: document.querySelector('#hMenu').classList.contains('open'), sheet: document.querySelector('#v8Sheet').classList.contains('open'), lang: document.querySelector('#lang2ov').classList.contains('open') }));
  const openSize = async (page) => { await page.click('#btnMenu'); await page.waitForTimeout(300); await page.click('[data-r2s="size"]'); await page.waitForTimeout(300); };
  // באפליקציה: "חזור" של הטלפון שולח Esc (Place.BACK_JS)
  const app = await newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 11) Chrome/120 Mobile YamShoppingApp/2.3' });
  try {
    const { page } = app;
    await openSize(page); let s = await st(page); assert(s.sheet && !s.menu, 'גודל כתב לא נפתח: ' + JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); s = await st(page);
    assert(!s.sheet && s.menu, 'חזור ממסך גודל כתב לא החזיר להגדרות: ' + JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); s = await st(page);
    assert(!s.menu && !s.sheet, 'חזור מההגדרות לא חזר לרשימה: ' + JSON.stringify(s));
    // שפה נפתחת מעל ההגדרות: חזור סוגר רק את השפה
    await page.click('#btnMenu'); await page.waitForTimeout(300); await page.click('[data-r2s="lang"]'); await page.waitForTimeout(300);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); s = await st(page);
    assert(!s.lang && s.menu, 'חזור מבחירת שפה סגר גם את ההגדרות: ' + JSON.stringify(s));
    // סגירה בכפתור ✕ לא מחזירה להגדרות
    await page.keyboard.press('Escape'); await openSize(page); await page.click('#btnCloseSheet'); await page.waitForTimeout(200); s = await st(page);
    assert(!s.sheet && !s.menu, 'סגירה ב-✕ פתחה שוב את ההגדרות: ' + JSON.stringify(s));
  } finally { await app.ctx.close(); }
  // בדפדפן: כפתור "חזור" של הדפדפן
  const web = await newPage();
  try {
    const { page, errors } = web;
    await openSize(page); await page.waitForTimeout(150);
    await page.goBack({ waitUntil: 'commit' }); await page.waitForTimeout(300); let s = await st(page);
    assert(!s.sheet && s.menu && page.url().includes('index.html'), 'חזור בדפדפן לא החזיר להגדרות: ' + JSON.stringify(s) + ' ' + page.url());
    await page.goBack({ waitUntil: 'commit' }); await page.waitForTimeout(300); s = await st(page);
    assert(!s.sheet && !s.menu && page.url().includes('index.html'), 'חזור בדפדפן מההגדרות לא חזר לרשימה: ' + JSON.stringify(s) + ' ' + page.url());
    // חלון שנסגר בכפתור לא משאיר צעד ריק בהיסטוריה
    await page.click('#btnMenu'); await page.waitForTimeout(200); await page.evaluate(() => document.querySelector('#hMenu [data-r2close]').click()); await page.waitForTimeout(400);
    assert(await page.evaluate(() => !(history.state && history.state.yb)), 'נשאר צעד ריק בהיסטוריה אחרי סגירת ההגדרות');
    assert(!errors.length, errors.join(' | '));
  } finally { await web.ctx.close(); }
});

await test('🧹 בלי כפילויות: תקציב, חיסכון, אלרגיות, התכתבות וכל החשבון — רק באזור האישי, לא בהגדרות', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { authUser = { id: 'tester', email: 't@example.com' }; document.querySelector('#btnMenu').click(); });
  await page.waitForTimeout(300);
  const dup = await page.evaluate(() => ['#miBudget50', '#miSave26', '#miAlg27', '#miChatSite', '#miFinish', '#miShop26', '#miUpload', '#miOff', '#miErr17', '#miSal26', '#miTop26', '#miVoice45', '#miNews29', '#miMembers', '#miMerge20', '#miAcct', '#miDelete', '#miLogout', 'details.mgrp[data-g="acct"]', '[data-r2s="out"]', '[data-r2s="devs"]']
    .filter((q) => { const e = document.querySelector('#hMenu ' + q); return e && e.offsetParent !== null; }));
  assert(!dup.length, 'עדיין מופיעים בהגדרות: ' + dup.join(', '));
  assert(await page.evaluate(() => ['#btnOff', '.tabx14', '#btnMic'].every((q) => { const e = document.querySelector(q); return e && e.getBoundingClientRect().width > 0; })), 'חסר במסך: סנכרון / קבלה / מיקרופון');
  assert(await page.evaluate(() => ['miBudget50', 'miSave26', 'miAlg27', 'miChatSite', 'miMembers', 'miMerge20', 'miAcct', 'miDelete'].every((id) => document.getElementById(id))), 'כפתור נמחק — יאמי וקיצורי דרך עוד לוחצים עליו');
  await page.evaluate(() => openMe('info')); await page.waitForTimeout(300);
  const me = await page.evaluate(() => ({ bud: !!document.querySelector('#meBody [data-bdgo]'), alg: !!document.querySelector('#me27alg #me27a'), chat: !!document.querySelector('#me9acct [data-q9="chat"]'), out: !!document.querySelector('#me9acct [data-q9="logout"]'),
    acct: [...document.querySelectorAll('#me9acct [data-me104acct]')].map((b) => b.dataset.me104acct).join(',') }));
  assert(me.bud && me.alg && me.chat && me.out && me.acct === 'devs,miMembers,miMerge20,miAcct,miDelete', 'חסר באזור האישי: ' + JSON.stringify(me));
  await page.evaluate(() => { document.querySelector('.mesec[data-k="me9acct"]').open = true; }); await page.click('#me9acct [data-me104acct="miMerge20"]'); await page.waitForTimeout(400);
  assert(await page.evaluate(() => !document.querySelector('#meOverlay').classList.contains('open') && !document.querySelector('#hMenu').classList.contains('open')), 'איחוד חשבונות מהאזור האישי לא נפתח כמו שצריך');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
  const pc = await newPage({ viewport: { width: 1400, height: 900 } });
  await pc.page.evaluate(() => openMe('info')); await pc.page.waitForTimeout(300);
  const t = await pc.page.evaluate(() => [...document.querySelectorAll('#meBody .metiles .metile')].filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()));
  assert(!t.some((x) => /תקציב הבית|המוניטין|נותני שירות|מה קניתי/.test(x)), 'במחשב אריח חוזר על לשונית בצד: ' + t.join(' | '));
  await pc.ctx.close();
});

await test('📱 מכשירים מחוברים: באזור האישי, "המכשיר הזה", ניתוק באישור בלחיצה שנייה, ויציאה רק מהמכשיר הזה', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => {
    const now = Date.now(), iso = (m) => new Date(now - m * 60e3).toISOString();
    window.__rpc = []; sb = window.__stub({ 'rpc:my_devices': [
      { id: 's1', kind: 'site', label: 'מחשב · Windows · Chrome', ua: '', first_at: iso(9000), last_at: iso(1), current: true },
      { id: 's2', kind: 'app', label: 'SM-A546E · Android', ua: '', first_at: iso(30000), last_at: iso(200), current: false },
      { id: 's3', kind: '', label: '', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', first_at: iso(90000), last_at: iso(5000), current: false }],
      'rpc:my_device_off': 1 });
    const rpc = sb.rpc; sb.rpc = (n, a) => { window.__rpc.push(n); return rpc(n, a); };
    authUser = { id: 'tester', email: 't@example.com' };
    openMe('info');
  });
  await page.waitForTimeout(300);
  assert(await page.evaluate(() => !document.querySelector('#r2s3 [data-r2s="devs"]')), '"מכשירים מחוברים" עדיין כפול בהגדרות');
  await page.evaluate(() => { document.querySelector('.mesec[data-k="me9acct"]').open = true; });
  assert(await page.evaluate(() => !!document.querySelector('#me9acct [data-me104acct="devs"] .nw100')), 'אין "מכשירים מחוברים" עם "חדש" בכרטיס "החשבון" באזור האישי');
  await page.click('#me9acct [data-me104acct="devs"]'); await page.waitForTimeout(400);
  const r = await page.evaluate(() => ({ rows: document.querySelectorAll('.dv101').length, cur: document.querySelectorAll('.dv101.cur .dvme').length, offs: document.querySelectorAll('.dv101 [data-off]').length,
    app: /באפליקציה/.test(document.querySelector('[data-dv="s2"]').textContent), ios: /iOS · Safari/.test(document.querySelector('[data-dv="s3"]').textContent), all: !!document.querySelector('[data-offall]') }));
  assert(r.rows === 3 && r.cur === 1 && r.offs === 2 && r.app && r.ios && r.all, 'הרשימה לא נכונה: ' + JSON.stringify(r));
  await page.click('[data-off="s2"]'); await page.waitForTimeout(100);
  assert(await page.evaluate(() => !window.__rpc.includes('my_device_off')), 'ניתק בלחיצה הראשונה, בלי אישור');
  await page.click('[data-off="s2"]'); await page.waitForTimeout(400);
  assert(await page.evaluate(() => window.__rpc.includes('my_device_off') && /נותק/.test(document.querySelector('#flash').textContent)), 'הניתוק לא נשלח');
  const out = await page.evaluate(async () => { let scope = 'none'; sb.auth.signOut = (o) => { scope = o && o.scope; return Promise.resolve({}); }; await safeSignOut(); return scope; });
  assert(out === 'local', '"יציאה מהחשבון" לא יוצאת רק מהמכשיר הזה: ' + out);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

// 📉 טלפון חלש: אנדרואיד סגר את חלון האתר (חסר זיכרון) והאפליקציה טענה מחדש — חוזרים לאותו מסך (js/102-restore.js). בפתיחה רגילה — לא
await test('📉 אחרי שחלון האתר נסגר מחוסר זיכרון חוזרים לאותו מסך, ותמונה גדולה מוקטנת', async () => {
  const place = (sv) => `localStorage.setItem('yam_place102',JSON.stringify({t:Date.now(),tab:'stores',sv:'${sv}',list:'',y:0,py:0}));`;
  const crash = `window.YamApp={lastCrash:(()=>{let q=[JSON.stringify({msg:'x',where:'onRenderProcessGone',at:Date.now()-3000})];return()=>q.shift()||'';})()};`;
  const a = await newPage({ init: place('dir') });
  try {
    const v = await a.page.evaluate(() => [tab, storesView]);
    assert(v[1] !== 'dir' || v[0] !== 'stores', 'בפתיחה רגילה (בלי סגירה) המסך השתנה: ' + v);
  } finally { await a.ctx.close(); }
  const b = await newPage({ init: place('dir') + crash });
  try {
    await b.page.waitForFunction(() => tab === 'stores' && storesView === 'dir', null, { timeout: 8000 }).catch(() => {});
    const v = await b.page.evaluate(() => [tab, storesView]);
    assert(v[0] === 'stores' && v[1] === 'dir', 'לא חזרנו לחנויות ← החנויות: ' + v);
    const r = await b.page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; c.getContext('2d').fillRect(0, 0, 50, 50);
      const f = new File([await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9))], 'a.jpg', { type: 'image/jpeg' });
      const dim = (d) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im.width + 'x' + im.height); im.src = d; });
      return [await dim(await shrinkImage(f, 1280)), await dim(await shrinkPic(f)), await dim(await fileToImage(f, 420, 150000))];
    });
    assert(r.join() === '1280x853,900x600,420x280', 'גודל התמונה אחרי ההקטנה: ' + r);
    assert(!b.errors.length, b.errors.join(' | '));
  } finally { await b.ctx.close(); }
});

await test('🛡️ אף בדיקה לא נתקלה בקוד שנחסם (CSP)', async () => { assert(!cspHits.size, [...cspHits].join(' | ')); });

await test('🥚 "ביצים L" בלי מספר — יאמי שואלת כמה ביצים (צ\'אט והקלטה), והתשובה מוסיפה "ביצים L 30"', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(() => { sb = __stub({}); authUser = { id: 'me', email: 'x@y.z' }; curList().items = []; state.bot = []; render(); openBot(); });
  const say = async (t) => { await page.evaluate((t) => sendToBot(t), t); await page.waitForTimeout(500); };
  await say('תבנית ביצים L');
  const r = await page.evaluate(() => ({ n: curList().items.length, chips: [...document.querySelectorAll('#botChips button')].map((b) => b.dataset.chip), last: state.bot.slice(-1)[0].txt }));
  assert(r.n === 0 && /כמה ביצים/.test(r.last) && r.chips.includes('🥚 30'), 'יאמי לא שאלה: ' + JSON.stringify(r));
  await page.evaluate(() => document.querySelector('#botChips [data-chip="🥚 30"]').click()); await page.waitForTimeout(500);
  assert(await page.evaluate(() => curList().items.map((i) => i.n).join() === 'ביצים L 30'), 'לא נוסף ביצים L 30');
  await say('ביצים 30 L');
  assert(await page.evaluate(() => !/כמה ביצים/.test(state.bot.slice(-1)[0].txt)), 'עם מספר לא צריך לשאול');
  await page.evaluate(() => { document.querySelector('#botSheet').classList.remove('open'); curList().items = []; render(); voiceBox45(); v45.fin = 'לחם ביצים גדולות'; v45.interim = ''; voiceAdd45(); });
  await page.waitForTimeout(500);
  const v = await page.evaluate(() => ({ items: curList().items.map((i) => i.n), last: state.bot.slice(-1)[0].txt }));
  assert(v.items.join() === 'לחם' && /כמה ביצים/.test(v.last), 'בהקלטה: ' + JSON.stringify(v));
  await say('שלושים');
  assert(await page.evaluate(() => curList().items.some((i) => i.n === 'ביצים L 30')), 'שלושים לא הוסיף');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await browser.close(); server.close();
for (const r of results) console.log(r.join(' '));
const failed = results.filter((r) => r[0] === '❌').length;
console.log(failed ? `\n${failed} בדיקות נכשלו` : `\nכל ${results.length} הבדיקות עברו 🎉`);
process.exit(failed ? 1 : 0);
