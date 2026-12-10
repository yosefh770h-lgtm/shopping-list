/* 🔌 התקנה ועדכון של האפליקציה דרך כבל מהמחשב — חלון בתוך האתר (דצמבר 2026, במקום הדף הנפרד usb-update.html).
   WebUSB + ADB, ספריית Tango ב-vendor/tango-adb-2.6.4 (רישיון MIT). עובד בכרום/אדג' במחשב. צריך "ניפוי באגים ב-USB" בטלפון,
   ואישור של המשתמש באתר ובטלפון.
   נטען רק כשפותחים אותו (data-lazy="usb" ב-index.html, ראו js/lazy.js): openUsb101('reg'|'off').
   את רשימת המכשירים של הדפדפן ("רוצה להתחבר אל…") אי אפשר להסתיר או להחליף — כך הדפדפן מגן על המשתמש. לכן:
   לפני שהיא נפתחת מוצג הסבר שלנו, טלפון שכבר אושר מתחבר בלי שהיא מופיעה (getDevices), וכשלא נבחר טלפון — מסך עזרה.
   מכשיר מנוהל (Device Owner, למשל סינון): מציינים את זה ומשאירים את ההחלטה למשתמש. ההתקנה היא pm install רגיל,
   כך שמה שהסינון חוסם נשאר חסום — לא עוקפים שום חסימה. */
(function(){
const TANGO = '/vendor/tango-adb-2.6.4/tango-adb.min.js';
const APPS = {
  reg: { pkg: 'com.yamshopping.app', apk: '/download/yamshopping.apk', ver: '/download/app-version.json', tag: '', name: '📱 ים שופינג', sub: 'האפליקציה הרגילה, עם אינטרנט' },
  off: { pkg: 'com.yamshopping.offline', apk: '/download/yamshopping-offline.apk', ver: '/download/offline-version.json', tag: 'אופליין ', name: '📴 רשימת קניות אופליין', sub: 'בלי אינטרנט בכלל: לטלפון כשר, לנגן או לטלפון בלי גלישה' },
};
const TMP = '/data/local/tmp/yamshopping-update.apk';
const OK_KEY = 'yam_usb_ok';
let ov = null, adb = null, M = null, owner = '', pick = 'reg';
let info = { device: '', android: '', had: '', now: '' };
const app = () => APPS[pick] || APPS.reg;
const $ = (s) => ov && ov.querySelector(s);
const show = (s, on) => { const e = $(s); if (e) e.hidden = !on; };
const st = (txt, cls) => { const e = $('#u1St'); if (e) { e.textContent = txt || ''; e.className = 'u1st' + (cls ? ' ' + cls : ''); } };
const view = (v) => { ov.querySelectorAll('[data-u1v]').forEach((e) => { e.hidden = e.dataset.u1v !== v; }); const b = ov.querySelector('.u1body'); if (b) b.scrollTop = 0; };

/* 📊 כל ניסיון נרשם (usb_log) כדי לראות בבק אופיס ← 👀 מבקרים אם זה עובד: מי (לפי החשבון, ואורח לפי המזהה האקראי של המכשיר),
   הטלפון, גרסת האנדרואיד, אם מנוהל, מאיזו גרסה לאיזו, ומה יצא. בלי קבצים, אנשי קשר או מספרים מזהים של הטלפון */
const SB_URL = 'https://ygyfodxfbebnkwdcbjrp.supabase.co', SB_KEY = 'sb_publishable_ePRvA2OrDbBN3tbjbD3p-w_8maEwTCK';
function session() { try { const s = JSON.parse(localStorage.getItem('sb-ygyfodxfbebnkwdcbjrp-auth-token') || 'null'); return s && s.access_token && s.expires_at * 1000 > Date.now() + 30000 ? s : null; } catch (e) { return null; } }
function guestId() {
  try {
    let id = localStorage.getItem('yam_guest_id');
    if (!/^[0-9a-f-]{36}$/.test(id || '')) { id = crypto.randomUUID(); localStorage.setItem('yam_guest_id', id); }
    return id;
  } catch (e) { return null; }
}
function browser() {
  const u = navigator.userAgent, v = (re) => (u.match(re) || [])[1];
  const b = (v(/Edg\/(\d+)/) && 'Edge ' + v(/Edg\/(\d+)/)) || (v(/Chrome\/(\d+)/) && 'Chrome ' + v(/Chrome\/(\d+)/)) || (v(/Firefox\/(\d+)/) && 'Firefox ' + v(/Firefox\/(\d+)/)) || (/Safari\//.test(u) && 'Safari') || 'אחר';
  const os = /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /CrOS/.test(u) ? 'ChromeOS' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : '';
  return b + (os ? ' · ' + os : '');
}
/* בלי אינטרנט הרישום נשמר במחשב (עם השעה האמיתית) ונשלח בפעם הבאה שהחלון נפתח עם אינטרנט */
const QK = 'yam_usb_q';
const queue = () => { try { return JSON.parse(localStorage.getItem(QK) || '[]'); } catch (e) { return []; } };
const setQueue = (q) => { try { if (q.length) localStorage.setItem(QK, JSON.stringify(q.slice(-50))); else localStorage.removeItem(QK); } catch (e) {} };
function send(body) {
  const s = session();
  if (s) body.p_guest = null; else body.p_guest = body.p_guest || guestId();
  return fetch(SB_URL + '/rest/v1/rpc/usb_log', { method: 'POST', keepalive: true,
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + (s ? s.access_token : SB_KEY), 'Content-Type': 'application/json' },
    body: JSON.stringify(body) }).then((r) => r.ok, () => false);
}
function log(step, result, err) {
  try {
    const body = { p_step: step, p_result: result, p_device: info.device, p_android: info.android, p_managed: owner,
      p_had: info.had && app().tag + info.had, p_new: info.now && app().tag + info.now, p_err: String(err || '').slice(0, 200), p_browser: browser(), p_at: new Date().toISOString() };
    send(body).then((ok) => { if (!ok) setQueue(queue().concat(body)); });
  } catch (e) {}
}
async function flushQueue() {
  const q = queue(); if (!q.length || !navigator.onLine) return;
  setQueue([]);
  const left = [];
  for (const b of q) if (!(await send(b))) left.push(b);
  if (left.length) setQueue(queue().concat(left));
}

/* 💾 לשימוש בלי אינטרנט: בכל פתיחה עם אינטרנט נשמרים במחשב הקוד של החלון, רכיב החיבור והאפליקציות (רק כשיש גרסה חדשה).
   האתר עצמו כבר נשמר (sw.js), ו-sw.js מגיש את אלה מ-yam-usb-offline כשאין אינטרנט */
const OFF = 'yam-usb-offline';
async function keepOffline() {
  const note = $('#u1Off');
  if (!('caches' in window) || !note) return;
  const c = await caches.open(OFF);
  if (!navigator.onLine) {
    const r = await c.match('/__usb-ver'), v = r ? await r.text() : '';
    note.textContent = v ? '📴 אין אינטרנט: עובדים מהעותק ששמור במחשב (האפליקציה בגרסה ' + v + ').' : '📴 אין אינטרנט, ובמחשב הזה עוד לא נשמר עותק. צריך לפתוח את החלון פעם אחת עם אינטרנט.';
    note.hidden = false;
    return;
  }
  try {
    const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r; });
    const tag = document.querySelector('script[data-lazy="usb"]'), me = tag ? tag.getAttribute('src') : '';
    /* הדף הנפרד הישן (usb-update.html והקוד שלו) כבר לא בשימוש — מוחקים את העותק שלו, וקוד ישן של החלון */
    for (const k of await c.keys()) {
      const u = new URL(k.url), p = u.pathname;
      if (p === '/usb-update.html' || p.startsWith('/js/pages/') || (p === '/js/101-usb.js' && p + u.search !== me)) await c.delete(k);
    }
    await Promise.all([me, TANGO].filter(Boolean).map((u) => get(u).then((r) => c.put(u, r)).catch(() => null)));
    let ver = '';
    for (const a of Object.values(APPS)) {
      const vr = await get(a.ver), v = String((await vr.clone().json()).version || ''), key = '/__usb-ver' + (a.tag ? '-off' : '');
      const had = await c.match(key);
      if (v && (!had || v !== await had.text() || !(await c.match(a.apk)))) { await c.put(a.apk, await get(a.apk)); await c.put(key, new Response(v)); }
      await c.put(a.ver, vr);
      if (!a.tag) ver = v;
    }
    note.textContent = '💾 שמור במחשב הזה (האפליקציה בגרסה ' + ver + '): בפעם הבאה אפשר להתקין מכאן גם בלי אינטרנט.';
    note.hidden = false;
  } catch (e) {}
}

/* השוואת גרסאות "2.10" > "2.9" */
const cmpVer = (a, b) => {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0), pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
};

function fail(title, text, raw) {
  $('#u1ErrT').textContent = title;
  $('#u1ErrX').textContent = text || '';
  $('#u1ErrR').textContent = raw ? 'פרטים טכניים: ' + String(raw).slice(0, 300) : '';
  show('#u1Err', true);
  st('');
  show('#u1Prog', false);
}

/* הודעות ההתקנה של אנדרואיד (pm install) בעברית פשוטה */
function explainInstall(out) {
  const o = String(out);
  if (/UPDATE_INCOMPATIBLE|INCONSISTENT_CERTIFICATES|NO_MATCHING_ABIS/.test(o)) return ['לאפליקציה שבטלפון יש חתימה אחרת', 'האפליקציה שמותקנת עכשיו בטלפון לא הגיעה מהאתר שלנו, ולכן אי אפשר לעדכן אותה. אפשר להסיר אותה בטלפון ולהתקין מכאן מחדש. לפני כן כדאי לוודא שהרשימה שמורה בחשבון, כי הסרה מוחקת את מה שנשמר רק בטלפון.'];
  if (/USER_RESTRICTED/.test(o)) return ['הטלפון חוסם התקנה דרך הכבל', 'בשיאומי: הגדרות ← אפשרויות מפתחים ← מדליקים ״התקנה דרך USB״ ומנסים שוב. אם יש בטלפון סינון, ייתכן שהוא זה שחוסם.'];
  if (/VERSION_DOWNGRADE/.test(o)) return ['בטלפון כבר יש גרסה חדשה יותר', 'אין צורך לעדכן.'];
  if (/INSUFFICIENT_STORAGE/.test(o)) return ['אין מספיק מקום בטלפון', 'מפנים קצת מקום (תמונות, סרטונים או אפליקציות שלא צריך) ומנסים שוב.'];
  if (/VERIFICATION|ABORTED|REJECTED/.test(o)) return ['הטלפון לא אישר את ההתקנה', 'בדקו אם קפצה בטלפון שאלה (למשל של Play Protect) ואשרו אותה, ונסו שוב.'];
  if (/DISALLOW|POLICY|restrict/i.test(o)) return ['המכשיר חוסם התקנת אפליקציות', 'נראה שהמכשיר מנוהל (למשל על ידי סינון), והניהול לא מאפשר את ההתקנה.'];
  return ['ההתקנה לא הצליחה', 'נסו שוב. אם זה חוזר, שלחו לנו את הפרטים הטכניים שלמטה בצ׳אט התמיכה באתר.'];
}

const sh = (cmd) => adb.subprocess.noneProtocol.spawnWaitText(cmd);

/* האם המכשיר מנוהל על ידי סינון / MDM (Device Owner או Profile Owner של המשתמש הראשי) */
async function managedBy() {
  let out = '';
  try { out = await sh('dumpsys device_policy'); } catch (e) { return ''; }
  const m = out.match(/Device Owner[^\n]*\n(?:[^\n]*\n){0,4}?[^\n]*admin=ComponentInfo\{([^/}]+)/i)
    || out.match(/Profile Owner \(User 0\)[^\n]*\n(?:[^\n]*\n){0,4}?[^\n]*admin=ComponentInfo\{([^/}]+)/i);
  return m ? m[1] : '';
}
async function installedVersion() {
  try { const m = (await sh(['dumpsys', 'package', app().pkg])).match(/versionName=([^\s]+)/); return m ? m[1] : ''; } catch (e) { return ''; }
}
async function latest() {
  try { const r = await fetch(app().ver, { cache: 'no-cache' }); return (await r.json()).version || ''; } catch (e) { return ''; }
}

/* מה מותקן בטלפון לעומת מה שבאתר — לפי האפליקציה שנבחרה (מתעדכן גם כשמחליפים בחירה אחרי החיבור) */
async function versions() {
  const [have, now] = await Promise.all([installedVersion(), latest()]);
  info.had = have || ''; info.now = now || '';
  $('#u1App').textContent = app().name;
  $('#u1Have').textContent = have || 'לא מותקנת';
  $('#u1New').textContent = now || '?';
  const btn = $('#u1Inst');
  let msg;
  if (have && now && cmpVer(have, now) >= 0) { msg = '✅ בטלפון כבר יש את הגרסה העדכנית. אפשר להתקין שוב אם משהו לא עובד.'; btn.textContent = '🔁 להתקין שוב את אותה גרסה'; }
  else { msg = have ? 'יש גרסה חדשה. הרשימה והחשבון נשארים כמו שהם.' : 'האפליקציה עוד לא מותקנת בטלפון הזה.'; btn.textContent = have ? '⬆️ לעדכן לגרסה ' + now : '⬇️ להתקין את האפליקציה'; }
  if (owner) msg += ' 🛡️ המכשיר מנוהל על ידי תוכנה (' + owner + '), ולכן ההתקנה תצליח רק אם היא מאפשרת אותה.';
  $('#u1Msg').textContent = msg;
  show('#u1Inst', true); show('#u1Open', !!have); show('#u1Done', true);
}

/* מבקשים מהדפדפן את רשימת המכשירים שלו. לא נבחר טלפון (גם "לא נמצאו מכשירים תואמים") — מסך העזרה */
async function choose(mgr) {
  st('');
  try { return await mgr.requestDevice(); } catch (e) {
    const msg = String(e && (e.message || e));
    if (/No device selected|NotFoundError/i.test(msg) || e && e.name === 'NotFoundError') return null;
    throw e;
  }
}

async function connect(direct) {
  show('#u1Err', false);
  try {
    st('טוענים את רכיב החיבור…');
    M = M || await import(TANGO);
    const mgr = M.AdbDaemonWebUsbDeviceManager.BROWSER;
    if (!mgr) { log('connect', 'no_webusb'); view('start'); fail('הדפדפן לא תומך בחיבור בכבל', 'פתחו את האתר במחשב, בכרום או באדג׳.'); return; }
    /* טלפון שכבר אושר במחשב הזה — מתחברים ישר, בלי שום חלון */
    let dev = (await mgr.getDevices().catch(() => []))[0];
    if (!dev && !direct) { st(''); view('pre'); return; }
    if (!dev) dev = await choose(mgr);
    if (!dev) { log('connect', 'cancel'); view('help'); return; }
    view('dev');
    let conn;
    try { conn = await dev.connect(); } catch (e) {
      if (e instanceof M.AdbDaemonWebUsbDevice.DeviceBusyError) { log('connect', 'busy', e.message); fail('תוכנה אחרת במחשב כבר מחוברת לטלפון', 'סגרו תוכנות כמו Smart Switch, ADB או Android Studio (ואם צריך גם את התהליך adb.exe), נתקו וחברו את הכבל, ונסו שוב.', e.message); return; }
      throw e;
    }
    $('#u1Name').textContent = 'מתחברים…'; $('#u1And').textContent = '…';
    st('📱 בטלפון: אשרו ״לאפשר ניפוי באגים ב-USB?״ (אפשר לסמן ״תמיד מהמחשב הזה״)…', 'warn');
    const store = new M.AdbWebCredentialStore('ים שופינג');
    const transport = await M.AdbDaemonTransport.authenticate({ serial: dev.serial, connection: conn, credentialStore: store });
    adb = new M.Adb(transport);
    adb.disconnected.then(() => { if (adb) { adb = null; st('הטלפון התנתק.', 'warn'); show('#u1Inst', false); show('#u1Open', false); show('#u1Done', false); show('#u1Again', true); } });
    st('מחובר. בודקים את הטלפון…');
    const [brand, model, release, sdk] = await Promise.all(['ro.product.manufacturer', 'ro.product.model', 'ro.build.version.release', 'ro.build.version.sdk'].map((k) => adb.getProp(k).catch(() => '')));
    info.device = [brand, model].filter(Boolean).join(' '); info.android = release || '';
    $('#u1Name').textContent = info.device || 'מכשיר אנדרואיד';
    $('#u1And').textContent = release || '?';
    if (+sdk && +sdk < 24) { log('connect', 'old_android'); fail('גרסת האנדרואיד ישנה מדי', 'האפליקציה צריכה אנדרואיד 7 ומעלה.'); return disconnect(true); }
    owner = await managedBy();
    await versions();
    log('connect', 'ok');
    st('');
  } catch (e) {
    const msg = String(e && (e.message || e));
    log('connect', /Access denied|SecurityError|NotAllowed/i.test(msg) ? 'denied' : 'conn_fail', msg);
    view('dev'); show('#u1Again', true);
    if (/Access denied|SecurityError|NotAllowed/i.test(msg)) fail('הדפדפן לא קיבל גישה לטלפון', 'נתקו וחברו את הכבל ונסו שוב. בווינדוס ייתכן שצריך להתקין דרייבר USB של יצרן הטלפון.', msg);
    else fail('החיבור לטלפון נכשל', 'נתקו וחברו את הכבל, ודאו שאישרתם בטלפון את ״ניפוי באגים ב-USB״, ונסו שוב.', msg);
    await disconnect(true);
  }
}

async function install() {
  if (!adb) return;
  show('#u1Err', false);
  const btn = $('#u1Inst'), prog = $('#u1Prog');
  btn.disabled = true;
  try {
    st('מורידים את האפליקציה מהאתר…');
    prog.value = 0; show('#u1Prog', true);
    const r = await fetch(app().apk, { cache: 'no-cache' });
    if (!r.ok) throw new Error('download ' + r.status);
    const total = +r.headers.get('content-length') || 0;
    const reader = r.body.getReader();
    const parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (total) prog.value = Math.round(got / total * 40); }
    const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }

    st('מעבירים לטלפון…');
    const CH = 64 * 1024; let sent = 0;
    const file = new M.ReadableStream({ pull(c) { if (sent >= buf.length) { c.close(); return; } const end = Math.min(sent + CH, buf.length); c.enqueue(buf.subarray(sent, end)); sent = end; prog.value = 40 + Math.round(sent / buf.length * 40); } });
    const sync = await adb.sync();
    try { await sync.write({ filename: TMP, file, permission: 0o644 }); } finally { await sync.dispose(); }

    st('מתקינים בטלפון… (אם הטלפון שואל משהו, אשרו)', 'warn');
    prog.value = 85;
    const out = await sh(['pm', 'install', '-r', TMP]);
    await sh(['rm', '-f', TMP]).catch(() => {});
    prog.value = 100;
    if (/Success/.test(out)) {
      const v = await installedVersion();
      log('install', 'ok', v ? 'now ' + v : '');
      $('#u1Have').textContent = v || '✓';
      $('#u1Msg').textContent = '';
      st('✅ האפליקציה הותקנה' + (v ? ' (גרסה ' + v + ')' : '') + '. אפשר לנתק את הכבל.', 'ok');
      show('#u1Inst', false); show('#u1Open', true); show('#u1After', true);
    } else {
      log('install', 'fail', out.trim());
      if (owner && !/VERSION_DOWNGRADE|INSUFFICIENT_STORAGE/.test(out)) fail('העדכון לא הותקן בגלל הסינון', 'במכשיר הזה יש סינון (' + owner + '), והוא זה שלא אישר את ההתקנה. הבעיה היא לא באפליקציה ולא בכבל.', out.trim());
      else { const [t, x] = explainInstall(out); fail(t, x, out.trim()); }
    }
  } catch (e) {
    log('install', 'stopped', e && (e.message || e));
    fail('ההתקנה נעצרה באמצע', 'בדקו שהכבל מחובר ונסו שוב.', e && (e.message || e));
  } finally {
    btn.disabled = false;
    setTimeout(() => show('#u1Prog', false), 1500);
  }
}

async function openApp() {
  if (!adb) return;
  try { await sh(['monkey', '-p', app().pkg, '-c', 'android.intent.category.LAUNCHER', '1']); st('▶️ האפליקציה נפתחה בטלפון.', 'ok'); } catch (e) { st('לא הצלחנו לפתוח. פתחו אותה בטלפון.', 'warn'); }
}

async function disconnect(quiet) {
  const a = adb; adb = null; owner = '';
  if (a) { try { await a.close(); } catch (e) {} }
  if (!ov) return;
  show('#u1Inst', false); show('#u1Open', false); show('#u1Done', false);
  if (!quiet && $('#u1Err').hidden) { st('נותק. אפשר להוציא את הכבל. מומלץ לכבות את ״ניפוי באגים ב-USB״ בטלפון.', 'ok'); show('#u1Again', true); show('#u1After', true); }
}

/* ---------- החלון ---------- */
const BRANDS = [
  ['סמסונג (Samsung)', ['<b>הגדרות ← אודות הטלפון ← פרטי תוכנה</b>, ולוחצים 7 פעמים על <b>״מספר Build״</b>. אם יש קוד נעילה, מקלידים אותו.', 'חוזרים להגדרות. בסוף הרשימה הופיע <b>״אפשרויות מפתחים״</b>. נכנסים ומדליקים <b>״ניפוי באגים ב-USB״</b>.', 'בטלפונים חדשים (One UI 6 ומעלה): <b>הגדרות ← אבטחה ופרטיות ← חוסם אוטומטי</b> (Auto Blocker). כשהוא דולק הוא חוסם פקודות בכבל, אז מכבים אותו לזמן ההתקנה, ואפשר להדליק שוב אחרי.']],
  ['שיאומי, רדמי, פוקו (Xiaomi, Redmi, POCO)', ['<b>הגדרות ← אודות הטלפון</b>, ולוחצים 7 פעמים על <b>״גרסת MIUI״</b> או <b>״גרסת מערכת ההפעלה״</b> (HyperOS).', '<b>הגדרות ← הגדרות נוספות ← אפשרויות מפתחים</b>, ומדליקים <b>״ניפוי באגים ב-USB״</b>.', 'באותו מסך מדליקים גם <b>״התקנה דרך USB״</b>. בלי זה ההתקנה תיחסם. (לפעמים שיאומי מבקשת להיכנס לחשבון Mi ולהכניס סים כדי להדליק אותו.)']],
  ['גוגל פיקסל, מוטורולה, נוקיה (Google Pixel, Motorola, Nokia)', ['<b>הגדרות ← מידע על הטלפון</b>, ולוחצים 7 פעמים על <b>״מספר Build״</b>.', '<b>הגדרות ← מערכת ← אפשרויות למפתחים</b>, ומדליקים <b>״ניפוי באגים ב-USB״</b>.']],
  ['יוניהרץ: ג׳לי סטאר, ג׳לי, אטום, טיטאן (Unihertz)', ['<b>הגדרות ← מידע על הטלפון</b>, ולוחצים 7 פעמים על <b>״מספר Build״</b> (המסך קטן, צריך לגלול עד הסוף).', '<b>הגדרות ← מערכת ← אפשרויות למפתחים</b>, ומדליקים <b>״ניפוי באגים ב-USB״</b>.', 'מחברים בכבל USB-C שמעביר נתונים. אם הטלפון שואל מה לעשות עם החיבור, בוחרים ״העברת קבצים״.']],
  ['אופו, ריאלמי, וואן פלוס (OPPO, realme, OnePlus)', ['<b>הגדרות ← אודות המכשיר ← גרסה</b>, ולוחצים 7 פעמים על <b>״מספר Build״</b>.', '<b>הגדרות ← הגדרות נוספות</b> (או <b>הגדרות מערכת</b>) <b>← אפשרויות מפתחים</b>, ומדליקים <b>״ניפוי באגים ב-USB״</b>.']],
  ['וואווי, הונור (Huawei, Honor)', ['<b>הגדרות ← אודות הטלפון</b>, ולוחצים 7 פעמים על <b>״מספר Build״</b>.', '<b>הגדרות ← מערכת ועדכונים ← אפשרויות מפתחים</b>, ומדליקים <b>״ניפוי באגים ב-USB״</b>, וגם <b>״אפשר ניפוי באגים ADB במצב טעינה בלבד״</b> אם יש.']],
  ['יצרן אחר / נגן', ['מחפשים בהגדרות (בזכוכית המגדלת) <b>״מספר Build״</b> ולוחצים עליו 7 פעמים.', 'מחפשים בהגדרות <b>״ניפוי באגים״</b> (או USB debugging) ומדליקים.']],
];
const guide = () => '<div class="u1brands">' + BRANDS.map(([n, s]) => '<details><summary>' + n + '</summary><ol>' + s.map((x) => '<li>' + x + '</li>').join('') + '</ol></details>').join('') + '</div>' +
  '<p class="u1m">השמות יכולים להשתנות קצת לפי הדגם. אם לא מוצאים, מחפשים בהגדרות ״מספר Build״ ו״ניפוי באגים״.</p>';

function html() {
  const inApp = /YamShoppingApp\//.test(navigator.userAgent), can = 'usb' in navigator && !inApp;
  return '<div class="panel tall u1panel"><div class="phead"><b>🔌 התקנה בכבל מהמחשב</b><button type="button" aria-label="סגירה">✕</button></div><div class="u1body">' +
  /* 1. התחלה */
  '<section data-u1v="start">' +
    '<p class="u1lead">מחברים את הטלפון למחשב בכבל, והאתר מתקין או מעדכן בו את האפליקציה. שום דבר לא קורה בלי שתאשרו.</p>' +
    (can ? '' : '<div class="u1box warn"><b>⚠️ ' + (inApp ? 'עושים את זה מהמחשב' : 'הדפדפן הזה לא יכול לדבר עם הטלפון בכבל') + '</b><p>' +
      (inApp ? 'פותחים במחשב את האתר בכרום או באדג׳, ⚙️ הגדרות ← האפליקציה ← 🔌 התקנה בכבל, ומחברים אליו את הטלפון.' : 'צריך לפתוח את האתר <b>במחשב</b>, בדפדפן <b>Chrome</b> או <b>Edge</b> (לא פיירפוקס ולא ספארי).') +
      '</p><p class="u1m">אפשר גם להוריד את הקובץ ולהעביר אותו לטלפון בדרך אחרת: <a href="/download/yamshopping.apk" download="yamshopping.apk">⬇️ הורדת האפליקציה (APK)</a></p></div>') +
    '<h4 class="u1h">איזו אפליקציה להתקין?</h4><div class="u1apps" role="radiogroup" aria-label="איזו אפליקציה להתקין">' +
      Object.entries(APPS).map(([k, a]) => '<label class="u1app"><input type="radio" name="u1app" value="' + k + '"><span><b>' + a.name + '</b><small>' + a.sub + '</small></span></label>').join('') + '</div>' +
    '<h4 class="u1h">מכינים את הטלפון (פעם אחת)</h4>' +
    '<p class="u1p">מדליקים בטלפון <b>״ניפוי באגים ב-USB״</b> (בתפריט ״אפשרויות מפתחים״, שנפתח אחרי 7 לחיצות על מספר הגרסה), ומחברים <b>בכבל שמעביר נתונים</b>.</p>' +
    '<details class="u1more"><summary>📱 איך מדליקים, לפי יצרן הטלפון</summary>' + guide() + '</details>' +
    '<p class="u1m">📵 בטלפון כשר או מסונן ״ניפוי באגים״ חסום לפעמים על ידי הסינון. ההתקנה היא ההתקנה הרגילה של אנדרואיד ולא עוקפת שום חסימה.</p>' +
    '<label class="u1agree"><input type="checkbox" id="u1Agree"' + (can ? '' : ' disabled') + '> <span>אני מאשר/ת לאתר ים שופינג להתחבר לטלפון שלי דרך הכבל כדי להתקין או לעדכן בו את האפליקציה שבחרתי בלבד. האתר לא קורא קבצים, אנשי קשר או הודעות.</span></label>' +
    '<p class="u1m">📊 כדי לדעת שזה עובד ולתקן תקלות, נשמרים אצלנו: דגם הטלפון, גרסת האנדרואיד, אם יש בו תוכנת ניהול או סינון, גרסת האפליקציה לפני ואחרי, הדפדפן, ואם ההתקנה הצליחה או מה השגיאה. אם נכנסתם לחשבון, זה נשמר עם החשבון.</p>' +
    '<button type="button" class="u1go" id="u1Conn" disabled>🔌 חיבור הטלפון</button>' +
    '<p class="u1m" id="u1Tip">טלפון שכבר חובר למחשב הזה מתחבר מיד. בפעם הראשונה נסביר כל צעד לפני שהוא קורה.</p>' +
    '<p class="u1m" id="u1Off" hidden></p>' +
  '</section>' +
  /* 2. לפני רשימת המכשירים של הדפדפן */
  '<section data-u1v="pre" hidden>' +
    '<h4 class="u1h">שלושה צעדים קצרים</h4><ol class="u1steps">' +
      '<li><b>הטלפון מחובר בכבל, פתוח (לא נעול)</b><span>ו״ניפוי באגים ב-USB״ דולק בו.</span></li>' +
      '<li><b>בוחרים את הטלפון ברשימה</b><span>אחרי ״המשך״ ייפתח למעלה חלון קטן של הדפדפן. מסמנים בו את הטלפון ולוחצים <b>״התחברות״</b>.</span></li>' +
      '<li><b>מאשרים בטלפון</b><span>הטלפון ישאל ״לאפשר ניפוי באגים ב-USB?״. מסמנים ״תמיד מהמחשב הזה״ ומאשרים.</span></li></ol>' +
    '<div class="u1box"><p>🔒 את החלון הקטן מציג הדפדפן עצמו, ואף אתר לא יכול לדלג עליו או לשנות אותו: כך הדפדפן מוודא שרק אתם מחליטים למי מותר להתחבר. הוא מופיע רק בפעם הראשונה. בפעמים הבאות המחשב זוכר את הטלפון.</p></div>' +
    '<div class="u1row"><button type="button" class="u1go" id="u1PreGo">המשך</button><button type="button" class="u1sec" data-u1back>חזרה</button></div>' +
  '</section>' +
  /* 3. לא נבחר טלפון / "לא נמצאו מכשירים תואמים" */
  '<section data-u1v="help" hidden>' +
    '<h4 class="u1h">הטלפון לא הופיע ברשימה?</h4>' +
    '<p class="u1p">אם בחלון של הדפדפן היה כתוב <b>״לא נמצאו מכשירים תואמים״</b>, המחשב לא רואה את הטלפון כמכשיר שאפשר להתקין בו. בודקים לפי הסדר:</p>' +
    '<ol class="u1fix">' +
      '<li><b>״ניפוי באגים ב-USB״ דולק?</b><span>זו הסיבה הנפוצה ביותר. בלי זה הטלפון לא מופיע בכלל. <a href="#" data-u1guide>איך מדליקים</a></span></li>' +
      '<li><b>הכבל מעביר נתונים?</b><span>הרבה כבלים (בעיקר הקצרים שמגיעים עם מטען) הם לטעינה בלבד. מנסים כבל אחר, רצוי זה שהגיע עם הטלפון.</span></li>' +
      '<li><b>הטלפון פתוח, ובחרתם ״העברת קבצים״?</b><span>פותחים את נעילת המסך. אם בטלפון מופיעה הודעה על חיבור USB, בוחרים ״העברת קבצים״ (ולא ״טעינה בלבד״).</span></li>' +
      '<li><b>קפצה בטלפון שאלה ״לאפשר ניפוי באגים ב-USB?״</b><span>מאשרים אותה. אם פספסתם: מנתקים ומחברים שוב את הכבל.</span></li>' +
      '<li><b>תוכנה אחרת מחזיקה את הטלפון?</b><span>סוגרים Android Studio, Smart Switch, תוכנות ADB או scrcpy. רק תוכנה אחת יכולה לדבר עם הטלפון בכל רגע.</span></li>' +
      '<li><b>שקע אחר, ודרייבר בווינדוס</b><span>מנסים שקע USB אחר במחשב (לא דרך מפצל). בווינדוס לפעמים צריך דרייבר של יצרן הטלפון (למשל Samsung USB Driver) או Google USB Driver.</span></li>' +
    '</ol>' +
    '<div class="u1guide" hidden>' + guide() + '</div>' +
    '<div class="u1row"><button type="button" class="u1go" id="u1Retry">🔁 לנסות שוב</button><button type="button" class="u1sec" data-u1back>חזרה</button></div>' +
  '</section>' +
  /* 4. מחובר */
  '<section data-u1v="dev" hidden>' +
    '<div class="u1dev"><div class="u1devh">📱 <b id="u1Name">מתחברים…</b></div><dl>' +
      '<dt>אנדרואיד</dt><dd id="u1And">…</dd><dt>אפליקציה</dt><dd id="u1App"></dd><dt>בטלפון עכשיו</dt><dd id="u1Have">…</dd><dt>הגרסה באתר</dt><dd id="u1New">…</dd></dl>' +
      '<p class="u1p" id="u1Msg"></p>' +
      '<div class="u1row"><button type="button" class="u1go" id="u1Inst" hidden>⬇️ להתקין</button><button type="button" class="u1sec" id="u1Open" hidden>▶️ לפתוח בטלפון</button><button type="button" class="u1sec" id="u1Done" hidden>✔️ סיימתי, לנתק</button><button type="button" class="u1sec" id="u1Again" hidden>🔌 לחבר שוב</button></div></div>' +
    '<div class="u1box ok" id="u1After" hidden><p>מנתקים את הכבל. מומלץ לכבות עכשיו את ״ניפוי באגים ב-USB״ בטלפון, ולהדליק שוב רק כשמעדכנים כך בפעם הבאה.</p></div>' +
  '</section>' +
  '<progress id="u1Prog" max="100" value="0" hidden></progress>' +
  '<div class="u1st" id="u1St" role="status" aria-live="polite"></div>' +
  '<div class="u1box bad" id="u1Err" hidden><b>❌ <span id="u1ErrT"></span></b><p id="u1ErrX"></p><p class="u1m" id="u1ErrR"></p></div>' +
  '<p class="u1m u1foot">🔒 הקובץ שמותקן הוא האפליקציה החתומה שלנו, ישר מהאתר. החיבור לטלפון קורה רק בתוך הדפדפן במחשב שלכם (רכיב החיבור: הספרייה הפתוחה Tango, רישיון MIT).</p>' +
  '</div></div>';
}

function close() { if (!ov) return; ov.classList.remove('open'); disconnect(true); }

function build() {
  ov = document.createElement('div'); ov.className = 'overlay u1ov'; ov.id = 'usb101';
  ov.innerHTML = html();
  /* ישר ב-body: כך js/027.js רושם אותו כחלון (Esc, "חזור", פוקוס) */
  document.body.appendChild(ov);
  const agree = $('#u1Agree'), conn = $('#u1Conn');
  try { if (localStorage.getItem(OK_KEY) && !agree.disabled) agree.checked = true; } catch (e) {}
  conn.disabled = !agree.checked;
  agree.addEventListener('change', () => { conn.disabled = !agree.checked; try { if (agree.checked) localStorage.setItem(OK_KEY, '1'); else localStorage.removeItem(OK_KEY); } catch (e) {} });
  ov.querySelectorAll('input[name="u1app"]').forEach((r) => r.addEventListener('change', () => { pick = r.value; mark(); show('#u1Err', false); if (adb) versions().catch(() => {}); }));
  ov.querySelector('.phead button').addEventListener('click', close);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) return close();
    if (e.target.closest('[data-u1back]')) { e.preventDefault(); show('#u1Err', false); st(''); view('start'); }
    if (e.target.closest('[data-u1guide]')) { e.preventDefault(); const g = $('.u1guide'); g.hidden = !g.hidden; }
  });
  conn.addEventListener('click', () => connect(false));
  /* "המשך" ו"לנסות שוב" — לחיצה של המשתמש, כך שהדפדפן מרשה לפתוח את הרשימה שלו */
  $('#u1PreGo').addEventListener('click', () => connect(true));
  $('#u1Retry').addEventListener('click', () => connect(true));
  $('#u1Again').addEventListener('click', () => { show('#u1Again', false); show('#u1After', false); connect(false); });
  $('#u1Inst').addEventListener('click', install);
  $('#u1Open').addEventListener('click', openApp);
  $('#u1Done').addEventListener('click', () => disconnect());
}
const mark = () => ov.querySelectorAll('label.u1app').forEach((l) => { const i = l.querySelector('input'); i.checked = i.value === pick; l.classList.toggle('on', i.checked); });

window.openUsb101 = function (which) {
  if (which === 'off' || which === 'reg') pick = which;
  if (!ov || !document.contains(ov)) build();
  const m = document.querySelector('#hMenu'); if (m) m.classList.remove('open');
  mark();
  if (!adb) { show('#u1Err', false); st(''); view('start'); }
  ov.classList.add('open');
  const inApp = /YamShoppingApp\//.test(navigator.userAgent);
  if (!('usb' in navigator) || inApp) { log('visit', inApp ? 'in_app' : 'no_webusb'); return; }
  /* רכיב החיבור נטען מראש, כדי שרשימת המכשירים של הדפדפן תיפתח מיד אחרי "המשך" */
  import(TANGO).then((m) => { M = M || m; }).catch(() => {});
  keepOffline();
  flushQueue();
};
window.addEventListener('online', flushQueue);
})();
