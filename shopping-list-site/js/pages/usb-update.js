/* 🔌 usb-update.html — התקנה/עדכון של האפליקציה דרך כבל מהמחשב (WebUSB + ADB, ספריית Tango ב-vendor/tango-adb-2.6.4).
   עובד בכרום/אדג' (גם בטלפון עם OTG). צריך "ניפוי באגים ב-USB" בטלפון, ואישור של המשתמש בדף ובטלפון.
   לא עוקפים סינון: מכשיר שיש לו Device Owner (חברת סינון / MDM) — עוצרים ומסבירים לפנות לסינון. */
const PKG = 'com.yamshopping.app';
const APK = '/download/yamshopping.apk';
const TMP = '/data/local/tmp/yamshopping-update.apk';
const $ = (s) => document.querySelector(s);
const st = (txt, cls) => { const e = $('#st'); e.textContent = txt || ''; e.className = cls || ''; };
const show = (s, on) => { $(s).hidden = !on; };
let adb = null;
let M = null;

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
  if (/USER_RESTRICTED/.test(o)) return ['הטלפון חוסם התקנה דרך הכבל', 'בשיאומי: הגדרות ← אפשרויות מפתחים ← מדליקים ״התקנה דרך USB״ ומנסים שוב. אם יש בטלפון סינון, ההתקנה חסומה על ידו, וצריך לבקש מחברת הסינון לאשר את האפליקציה.'];
  if (/VERSION_DOWNGRADE/.test(o)) return ['בטלפון כבר יש גרסה חדשה יותר', 'אין צורך לעדכן.'];
  if (/INSUFFICIENT_STORAGE/.test(o)) return ['אין מספיק מקום בטלפון', 'מפנים קצת מקום (תמונות, סרטונים או אפליקציות שלא צריך) ומנסים שוב.'];
  if (/VERIFICATION|ABORTED|REJECTED/.test(o)) return ['הטלפון לא אישר את ההתקנה', 'בדקו אם קפצה בטלפון שאלה (למשל של Play Protect) ואשרו אותה, ונסו שוב.'];
  if (/DISALLOW|POLICY|restrict/i.test(o)) return ['המכשיר חוסם התקנת אפליקציות', 'נראה שהמכשיר מנוהל (למשל על ידי סינון). צריך לבקש מהגורם שמנהל אותו לאשר את האפליקציה.'];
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
    const out = await sh(['dumpsys', 'package', PKG]);
    const m = out.match(/versionName=([^\s]+)/);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

async function latest() {
  try { const r = await fetch('/download/app-version.json', { cache: 'no-cache' }); return (await r.json()).version || ''; } catch (e) { return ''; }
}

async function connect() {
  show('#errBox', false);
  show('#devBox', false);
  $('#connect').disabled = true;
  try {
    st('טוענים את רכיב החיבור…');
    M = M || await import('/vendor/tango-adb-2.6.4/tango-adb.min.js');
    const mgr = M.AdbDaemonWebUsbDeviceManager.BROWSER;
    if (!mgr) { fail('הדפדפן לא תומך בחיבור בכבל', 'פתחו את הדף במחשב, בכרום או באדג׳.'); return; }
    st('בוחרים את הטלפון בחלון של הדפדפן…');
    const dev = await mgr.requestDevice();
    if (!dev) { st('לא נבחר טלפון. אם הוא לא מופיע ברשימה, בדקו ש״ניפוי באגים ב-USB״ דולק ושהכבל מעביר נתונים.', 'warn'); return; }
    let conn;
    try { conn = await dev.connect(); } catch (e) {
      if (e instanceof M.AdbDaemonWebUsbDevice.DeviceBusyError) { fail('תוכנה אחרת במחשב כבר מחוברת לטלפון', 'סגרו תוכנות כמו Smart Switch, ADB או Android Studio (ואם צריך גם את תהליך adb.exe), נתקו וחברו את הכבל, ונסו שוב.', e.message); return; }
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
    show('#devBox', true);
    if (+sdk && +sdk < 24) { fail('גרסת האנדרואיד ישנה מדי', 'האפליקציה צריכה אנדרואיד 7 ומעלה.'); return disconnect(); }
    const owner = await managedBy();
    if (owner) {
      $('#devHave').textContent = await installedVersion() || 'לא מותקנת';
      $('#devNew').textContent = await latest() || '?';
      fail('המכשיר מנוהל על ידי סינון', 'במכשיר הזה יש תוכנה שמנהלת אותו (' + owner + '). אנחנו לא מתקינים אפליקציות בעקיפת הסינון. פנו לחברת הסינון ובקשו שיאשרו את האפליקציה ״ים שופינג״ (com.yamshopping.app), ואז היא תותקן ותתעדכן כרגיל.');
      return disconnect();
    }
    const [have, now] = await Promise.all([installedVersion(), latest()]);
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
    show('#install', true);
    show('#openApp', !!have);
    show('#done', true);
    st('');
  } catch (e) {
    const msg = String(e && (e.message || e));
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
    const r = await fetch(APK, { cache: 'no-cache' });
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
      $('#devHave').textContent = v || '✓';
      $('#devMsg').textContent = '';
      st('✅ האפליקציה הותקנה' + (v ? ' (גרסה ' + v + ')' : '') + '. אפשר לנתק את הכבל.', 'ok');
      show('#install', false);
      show('#openApp', true);
    } else {
      const [t, x] = explainInstall(out);
      fail(t, x, out.trim());
    }
  } catch (e) {
    fail('ההתקנה נעצרה באמצע', 'בדקו שהכבל מחובר ונסו שוב.', e && (e.message || e));
  } finally {
    btn.disabled = false;
    setTimeout(() => show('#prog', false), 1500);
  }
}

async function openApp() {
  if (!adb) return;
  try { await sh(['monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1']); st('▶️ האפליקציה נפתחה בטלפון.', 'ok'); } catch (e) { st('לא הצלחנו לפתוח. פתחו אותה בטלפון.', 'warn'); }
}

async function disconnect(quiet) {
  const a = adb; adb = null;
  if (a) { try { await a.close(); } catch (e) {} }
  show('#install', false); show('#openApp', false); show('#done', false);
  if (!quiet && $('#errBox').hidden) st('נותק. אפשר להוציא את הכבל. מומלץ לכבות את ״ניפוי באגים ב-USB״ בטלפון.', 'ok');
}

/* בדיקת תמיכה */
(function init() {
  const inApp = /YamShoppingApp\//.test(navigator.userAgent);
  if (!('usb' in navigator) || inApp) {
    show('#noUsb', true);
    if (inApp) $('#noUsbWhy').textContent = 'פתחו את הדף הזה במחשב (www.yamshopping.com/usb-update.html), בכרום או באדג׳, וחברו אליו את הטלפון בכבל.';
    $('#agree').disabled = true;
    return;
  }
  $('#agree').addEventListener('change', () => { $('#connect').disabled = !$('#agree').checked; });
  $('#connect').addEventListener('click', connect);
  $('#install').addEventListener('click', install);
  $('#openApp').addEventListener('click', openApp);
  $('#done').addEventListener('click', () => disconnect());
})();
