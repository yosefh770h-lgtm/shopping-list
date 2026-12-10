/* 🔌 usb-update.html — התקנה/עדכון של האפליקציה דרך כבל מהמחשב (WebUSB + ADB, ספריית Tango ב-vendor/tango-adb-2.6.4).
   עובד בכרום/אדג' (גם בטלפון עם OTG). צריך "ניפוי באגים ב-USB" בטלפון, ואישור של המשתמש בדף ובטלפון.
   מכשיר מנוהל (Device Owner, למשל סינון): מציינים את זה ומשאירים את ההחלטה למשתמש. ההתקנה היא pm install רגיל,
   כך שמה שהסינון חוסם נשאר חסום — לא עוקפים שום חסימה. */
/* שתי האפליקציות: הרגילה, והאפליקציה האופליין (בלי אינטרנט). ?app=offline בוחר מראש את האופליין */
const APPS = {
  reg: { pkg: 'com.yamshopping.app', apk: '/download/yamshopping.apk', ver: '/download/app-version.json', tag: '' },
  off: { pkg: 'com.yamshopping.offline', apk: '/download/yamshopping-offline.apk', ver: '/download/offline-version.json', tag: 'אופליין ' },
};
const app = () => APPS[(document.querySelector('input[name="app"]:checked') || {}).value] || APPS.reg;
const TMP = '/data/local/tmp/yamshopping-update.apk';
const $ = (s) => document.querySelector(s);
const st = (txt, cls) => { const e = $('#st'); e.textContent = txt || ''; e.className = cls || ''; };
const show = (s, on) => { $(s).hidden = !on; };
let adb = null;
let M = null;
let owner = '';
let info = { device: '', android: '', had: '', now: '' };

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
/* בלי אינטרנט הרישום נשמר במחשב (עם השעה האמיתית) ונשלח בפעם הבאה שהדף נפתח עם אינטרנט */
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

/* 💾 שמירה במחשב לשימוש בלי אינטרנט: בכל פתיחה עם אינטרנט נשמרים הדף, הקוד, רכיב החיבור והאפליקציה (רק כשיש גרסה חדשה).
   ה-Service Worker של האתר (sw.js) מגיש אותם כשאין אינטרנט */
const OFF = 'yam-usb-offline';
async function keepOffline() {
  const note = $('#offNote');
  if (!('caches' in window)) return;
  const c = await caches.open(OFF);
  const savedVer = async () => { const r = await c.match('/__usb-ver'); return r ? r.text() : ''; };
  if (!navigator.onLine) {
    const v = await savedVer();
    note.textContent = v ? '📴 אין אינטרנט: עובדים מהעותק ששמור במחשב (האפליקציה בגרסה ' + v + ').' : '📴 אין אינטרנט, ובמחשב הזה עוד לא נשמר עותק. צריך לפתוח את הדף פעם אחת עם אינטרנט.';
    note.hidden = false;
    return;
  }
  try {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    const get = (u) => fetch(u, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r; });
    const me = document.querySelector('script[src*="/js/pages/usb-update.js"]').getAttribute('src');
    const files = ['/usb-update.html', me, '/vendor/tango-adb-2.6.4/tango-adb.min.js', '/vendor/fonts/fonts-1.css', '/vendor/fonts/fonts-2.css', '/favicon.ico', '/icons/app-192.png'];
    const page = await get('/usb-update.html');
    if (location.pathname !== '/usb-update.html') await c.put(location.pathname, page.clone());
    await c.put('/usb-update.html', page);
    await Promise.all(files.slice(1).map((u) => get(u).then((r) => c.put(u, r)).catch(() => null)));
    for (const k of await c.keys()) { const u = new URL(k.url); if (u.pathname === '/js/pages/usb-update.js' && u.pathname + u.search !== me) await c.delete(k); }
    let ver = '';
    for (const a of Object.values(APPS)) {
      const vr = await get(a.ver), v = String((await vr.clone().json()).version || ''), key = '/__usb-ver' + (a.tag ? '-off' : '');
      const had = await c.match(key);
      if (v && (!had || v !== await had.text() || !(await c.match(a.apk)))) { await c.put(a.apk, await get(a.apk)); await c.put(key, new Response(v)); }
      await c.put(a.ver, vr);
      if (!a.tag) ver = v;
    }
    note.textContent = '💾 הדף והאפליקציה (גרסה ' + ver + ') שמורים במחשב הזה. בפעם הבאה אפשר לפתוח את הדף ולהתקין גם בלי אינטרנט.';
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
  $('#errTitle').textContent = title;
  $('#errText').textContent = text || '';
  $('#errRaw').textContent = raw ? 'פרטים טכניים: ' + String(raw).slice(0, 300) : '';
  show('#errBox', true);
  st('');
  show('#prog', false);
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
  try {
    const out = await sh(['dumpsys', 'package', app().pkg]);
    const m = out.match(/versionName=([^\s]+)/);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

async function latest() {
  try { const r = await fetch(app().ver, { cache: 'no-cache' }); return (await r.json()).version || ''; } catch (e) { return ''; }
}

/* 🪟 לפני שהדפדפן מציג את רשימת המכשירים שלו — הסבר קצר בתוך הדף, ורק אחרי "המשך" נפתחת הרשימה.
   את הרשימה עצמה אי אפשר להחליף או לדלג עליה (כך הדפדפן מגן על המשתמש), אבל היא מופיעה רק בפעם הראשונה */
function askFirst() {
  return new Promise((done) => {
    const box = $('#pre'), go = $('#preGo'), no = $('#preNo');
    const end = (ok) => { box.hidden = true; go.onclick = no.onclick = box.onclick = null; document.removeEventListener('keydown', esc); done(ok); };
    const esc = (e) => { if (e.key === 'Escape') end(false); };
    go.onclick = () => end(true); no.onclick = () => end(false);
    box.onclick = (e) => { if (e.target === box) end(false); };
    document.addEventListener('keydown', esc);
    box.hidden = false; go.focus();
  });
}

/* מה מותקן בטלפון לעומת מה שבאתר — לפי האפליקציה שנבחרה (מתעדכן גם כשמחליפים בחירה אחרי החיבור) */
async function versions() {
  const [have, now] = await Promise.all([installedVersion(), latest()]);
  info.had = have || ''; info.now = now || '';
  $('#devHave').textContent = have || 'לא מותקנת';
  $('#devNew').textContent = now || '?';
  const btn = $('#install');
  if (have && now && cmpVer(have, now) >= 0) {
    $('#devMsg').textContent = '✅ בטלפון כבר יש את הגרסה העדכנית. אפשר להתקין שוב אם משהו לא עובד.';
    btn.textContent = '🔁 להתקין שוב את אותה גרסה';
  } else {
    $('#devMsg').textContent = have ? 'יש גרסה חדשה. הרשימה והחשבון נשארים כמו שהם.' : 'האפליקציה עוד לא מותקנת בטלפון הזה.';
    btn.textContent = have ? '⬆️ לעדכן לגרסה ' + now : '⬇️ להתקין את האפליקציה';
  }
  if (owner) $('#devMsg').textContent += ' 🛡️ המכשיר מנוהל על ידי תוכנה (' + owner + '), ולכן ההתקנה תצליח רק אם היא מאפשרת אותה.';
  show('#install', true);
  show('#openApp', !!have);
  show('#done', true);
}

async function connect() {
  show('#errBox', false);
  show('#devBox', false);
  $('#connect').disabled = true;
  info = { device: '', android: '', had: '', now: '' }; owner = '';
  try {
    st('טוענים את רכיב החיבור…');
    M = M || await import('/vendor/tango-adb-2.6.4/tango-adb.min.js');
    const mgr = M.AdbDaemonWebUsbDeviceManager.BROWSER;
    if (!mgr) { log('connect', 'no_webusb'); fail('הדפדפן לא תומך בחיבור בכבל', 'פתחו את הדף במחשב, בכרום או באדג׳.'); return; }
    /* טלפון שכבר אושר במחשב הזה — מתחברים ישר, בלי שום חלון */
    let dev = (await mgr.getDevices().catch(() => []))[0];
    if (!dev) {
      st('');
      if (!(await askFirst())) { log('connect', 'cancel', 'pre'); return; }
      st('בוחרים את הטלפון ברשימה של הדפדפן ולוחצים ״התחברות״…');
      dev = await mgr.requestDevice();
    }
    if (!dev) { log('connect', 'cancel'); st('לא נבחר טלפון. אם הוא לא מופיע ברשימה, בדקו ש״ניפוי באגים ב-USB״ דולק ושהכבל מעביר נתונים.', 'warn'); return; }
    let conn;
    try { conn = await dev.connect(); } catch (e) {
      if (e instanceof M.AdbDaemonWebUsbDevice.DeviceBusyError) { log('connect', 'busy', e.message); fail('תוכנה אחרת במחשב כבר מחוברת לטלפון', 'סגרו תוכנות כמו Smart Switch, ADB או Android Studio (ואם צריך גם את תהליך adb.exe), נתקו וחברו את הכבל, ונסו שוב.', e.message); return; }
      throw e;
    }
    st('📱 בטלפון: אשרו ״לאפשר ניפוי באגים ב-USB?״ (אפשר לסמן ״תמיד מהמחשב הזה״)…', 'warn');
    const store = new M.AdbWebCredentialStore('ים שופינג');
    const transport = await M.AdbDaemonTransport.authenticate({ serial: dev.serial, connection: conn, credentialStore: store });
    adb = new M.Adb(transport);
    adb.disconnected.then(() => { if (adb) { adb = null; st('הטלפון התנתק.', 'warn'); show('#install', false); show('#openApp', false); show('#done', false); } });
    st('מחובר. בודקים את הטלפון…');
    const [brand, model, release, sdk] = await Promise.all(['ro.product.manufacturer', 'ro.product.model', 'ro.build.version.release', 'ro.build.version.sdk'].map((k) => adb.getProp(k).catch(() => '')));
    $('#devName').textContent = [brand, model].filter(Boolean).join(' ') || 'מכשיר אנדרואיד';
    $('#devAndroid').textContent = release || '?';
    info.device = [brand, model].filter(Boolean).join(' '); info.android = release || '';
    show('#devBox', true);
    if (+sdk && +sdk < 24) { log('connect', 'old_android'); fail('גרסת האנדרואיד ישנה מדי', 'האפליקציה צריכה אנדרואיד 7 ומעלה.'); return disconnect(); }
    owner = await managedBy();
    await versions();
    log('connect', 'ok');
    st('');
  } catch (e) {
    const msg = String(e && (e.message || e));
    log('connect', /No device selected|NotFoundError/i.test(msg) ? 'cancel' : /Access denied|SecurityError|NotAllowed/i.test(msg) ? 'denied' : 'conn_fail', msg);
    if (/No device selected|NotFoundError/i.test(msg)) st('לא נבחר טלפון.', 'warn');
    else if (/Access denied|SecurityError|NotAllowed/i.test(msg)) fail('הדפדפן לא קיבל גישה לטלפון', 'נתקו וחברו את הכבל ונסו שוב. בווינדוס ייתכן שצריך להתקין דרייבר USB של יצרן הטלפון.', msg);
    else fail('החיבור לטלפון נכשל', 'נתקו וחברו את הכבל, ודאו שאישרתם בטלפון את ״ניפוי באגים ב-USB״, ונסו שוב.', msg);
    await disconnect(true);
  } finally {
    $('#connect').disabled = !$('#agree').checked;
  }
}

async function install() {
  if (!adb) return;
  show('#errBox', false);
  const btn = $('#install');
  btn.disabled = true;
  const prog = $('#prog');
  try {
    st('מורידים את האפליקציה מהאתר…');
    prog.value = 0; show('#prog', true);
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
      $('#devHave').textContent = v || '✓';
      $('#devMsg').textContent = '';
      st('✅ האפליקציה הותקנה' + (v ? ' (גרסה ' + v + ')' : '') + '. אפשר לנתק את הכבל.', 'ok');
      show('#install', false);
      show('#openApp', true);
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
    setTimeout(() => show('#prog', false), 1500);
  }
}

async function openApp() {
  if (!adb) return;
  try { await sh(['monkey', '-p', app().pkg, '-c', 'android.intent.category.LAUNCHER', '1']); st('▶️ האפליקציה נפתחה בטלפון.', 'ok'); } catch (e) { st('לא הצלחנו לפתוח. פתחו אותה בטלפון.', 'warn'); }
}

async function disconnect(quiet) {
  const a = adb; adb = null; owner = '';
  if (a) { try { await a.close(); } catch (e) {} }
  show('#install', false); show('#openApp', false); show('#done', false);
  if (!quiet && $('#errBox').hidden) st('נותק. אפשר להוציא את הכבל. מומלץ לכבות את ״ניפוי באגים ב-USB״ בטלפון.', 'ok');
}

/* בדיקת תמיכה */
(function init() {
  const inApp = /YamShoppingApp\//.test(navigator.userAgent);
  if (!('usb' in navigator) || inApp) {
    show('#noUsb', true);
    log('visit', inApp ? 'in_app' : 'no_webusb');
    if (inApp) $('#noUsbWhy').textContent = 'פתחו את הדף הזה במחשב (www.yamshopping.com/usb-update.html), בכרום או באדג׳, וחברו אליו את הטלפון בכבל.';
    $('#agree').disabled = true;
    return;
  }
  if (/[?&]app=off/i.test(location.search)) document.querySelector('input[name="app"][value="off"]').checked = true;
  const mark = () => document.querySelectorAll('label.app').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
  mark();
  document.querySelectorAll('input[name="app"]').forEach((r) => r.addEventListener('change', () => { mark(); show('#errBox', false); if (adb) versions().catch(() => {}); }));
  /* רכיב החיבור נטען מראש, כדי שרשימת המכשירים של הדפדפן תיפתח מיד אחרי "המשך" */
  import('/vendor/tango-adb-2.6.4/tango-adb.min.js').then((m) => { M = M || m; }).catch(() => {});
  keepOffline();
  flushQueue();
  window.addEventListener('online', flushQueue);
  $('#agree').addEventListener('change', () => { $('#connect').disabled = !$('#agree').checked; });
  $('#connect').addEventListener('click', connect);
  $('#install').addEventListener('click', install);
  $('#openApp').addEventListener('click', openApp);
  $('#done').addEventListener('click', () => disconnect());
})();
