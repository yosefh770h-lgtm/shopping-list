import { DEFAULTS, diff, isShabbat, normalizeBase, who } from "./logic.js";

const local = chrome.storage.local;
// המפתח לא נגיש לסקריפט שרץ בתוך ג'ימייל
local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});

const randomKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// המפתח הפרטי של הדפדפן הזה: רק איתו השרת מחזיר את הנתונים. נשמר גם בסנכרון של כרום (אם פעיל), כדי לשרוד התקנה מחדש
let spaceP;
const space = () => (spaceP ??= (async () => {
  const mine = (await local.get("space")).space;
  if (mine) return mine;
  const s = (await chrome.storage.sync.get("space").catch(() => ({}))).space || randomKey();
  await local.remove(["messages", "seen"]); // שאריות מהגרסה שבה כולם ראו את אותה רשימה
  await local.set({ space: s });
  await chrome.storage.sync.set({ space: s }).catch(() => {});
  return s;
})());

const load = async () => {
  await space();
  const s = await local.get(["base", "key", "settings", "messages", "seen", "queue", "error", "checkedAt"]);
  return { messages: [], seen: null, queue: [], error: "", ...s, settings: { ...DEFAULTS, ...s.settings } };
};

async function api(path, body, cfg) {
  const { base, key } = cfg || (await load());
  if (!base) throw new Error("not_connected");
  const r = await fetch(`${base}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "x-tracker-key": key, "x-tracker-space": await space(), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(r.status === 401 ? "bad_key" : r.status === 404 ? "not_found" : r.status === 403 ? "forbidden" : "server");
  return r.json();
}

// תור עבודה אחד, כדי ששתי כתיבות לא ידרסו זו את זו
let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn));

// בקשות שלא הגיעו לשרת נשמרות ונשלחות שוב
async function flush() {
  while (true) {
    const { queue } = await load();
    if (!queue.length) return;
    // דחייה סופית של בקשה אחת לא תתקע את כל התור
    await api(queue[0].path, queue[0].body).catch((e) => { if (e.message !== "forbidden") throw e; });
    await local.set({ queue: queue.slice(1) });
  }
}
const enqueue = (path, body) => serial(async () => {
  const { queue } = await load();
  await local.set({ queue: [...queue, { path, body }].slice(-300) });
  await flush().catch(() => {});
});

const poll = () => serial(async () => {
  const st = await load();
  if (!st.base) return;
  try {
    await flush();
    const { messages } = await api("messages");
    const first = !st.seen; // חיבור ראשון במחשב הזה: לא להציף בהתראות על העבר
    const { opened, late, next } = diff(messages, st.seen || {}, st.settings);
    await local.set({ messages, error: "", checkedAt: Date.now() });
    // בשבת לא מתריעים ולא מסמנים כ"נראה" — הסיכום יוצג במוצאי שבת
    if (!(st.settings.quietShabbat && isShabbat())) {
      await local.set({ seen: next });
      if (!first) {
        if (st.settings.notifyOpen) notify("open", opened, (m) => `✓✓ ${who(m)} — ההודעה נפתחה`, (n) => `✓✓ ${n} הודעות נפתחו`);
        notify("late", late, (m) => `עדיין לא נפתח: ${who(m)}`, (n) => `${n} הודעות עדיין לא נפתחו`);
        await badge(opened.length);
      }
    } else if (first) await local.set({ seen: next });
    broadcast({ type: "marks", messages: marks(messages) });
  } catch (e) {
    await local.set({ error: ["bad_key", "not_found"].includes(e.message) ? e.message : "offline" });
  }
});

function notify(kind, list, one, many) {
  if (!list.length) return;
  const single = list.length === 1;
  chrome.notifications.create(single ? `${kind}:${list[0].token}` : `${kind}:many`, {
    type: "basic", iconUrl: "icons/icon-128.png",
    title: single ? one(list[0]) : many(list.length),
    contextMessage: single ? list[0].account : "",
    message: single ? list[0].subject || "(ללא נושא)" : list.slice(0, 4).map((m) => m.subject || who(m)).join(" · "),
  });
}
async function badge(add) {
  if (!add) return;
  const n = (parseInt(await chrome.action.getBadgeText({}), 10) || 0) + add;
  chrome.action.setBadgeBackgroundColor({ color: "#0b6b5d" });
  chrome.action.setBadgeText({ text: String(n) });
}
const marks = (ms) => ms.map(({ account, subject, recipients, status, opens }) => ({ account, subject, recipients, status, count: opens.length }));

async function gmailConfig() {
  const { base, settings, messages } = await load();
  return { base: base || "", trackByDefault: settings.trackByDefault, footer: settings.footer, messages: marks(messages) };
}
async function broadcast(msg) {
  for (const t of await chrome.tabs.query({ url: "https://mail.google.com/*" })) chrome.tabs.sendMessage(t.id, msg).catch(() => {});
}

// התמונה שבחלון הכתיבה לא תיטען מהמחשב של השולח, אחרת השליחה עצמה תיספר כפתיחה
async function blockOwnPixel(base) {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1],
    addRules: base ? [{
      id: 1, action: { type: "block" },
      condition: { urlFilter: `|${base}/p/`, initiatorDomains: ["mail.google.com"], resourceTypes: ["image"] },
    }] : [],
  });
}

// גרסה אישית מגיעה עם config.json (כתובת ומפתח) ומתחברת לבד. בלי הקובץ — ממלאים בחלון
async function autoConnect() {
  const { base, manualOff } = await local.get(["base", "manualOff"]);
  if (base || manualOff) return;
  let cfg;
  try { cfg = await (await fetch(chrome.runtime.getURL("config.json"))).json(); } catch { return; }
  await fromUi.connect(cfg).catch(() => {}); // אין אינטרנט? ננסה שוב בעוד דקה
}

const fromUi = {
  async connect({ base, key }) {
    const cfg = { base: normalizeBase(base), key: key.trim() };
    await api("ping", null, cfg);
    await blockOwnPixel(cfg.base);
    await local.set({ ...cfg, seen: null, messages: [], error: "" });
    await poll();
    broadcast({ type: "config", ...(await gmailConfig()) });
  },
  async disconnect() {
    await serial(() => local.remove(["base", "key", "messages", "seen", "queue", "error", "checkedAt"]));
    await local.set({ manualOff: true });
    await blockOwnPixel("");
    broadcast({ type: "config", ...(await gmailConfig()) });
  },
  async settings({ settings }) {
    await local.set({ settings: { ...(await load()).settings, ...settings } });
    broadcast({ type: "config", ...(await gmailConfig()) });
  },
  async remove({ token }) {
    await api("delete", { token });
    await serial(async () => local.set({ messages: (await load()).messages.filter((m) => m.token !== token) }));
  },
  refresh: poll,
};
const fromGmail = {
  account: ({ account }) => serial(async () => {
    const { accounts = [] } = await local.get("accounts");
    if (!accounts.includes(account)) await local.set({ accounts: [...accounts, account] });
  }),
  health: ({ state }) => local.set({ gmail: { state, at: Date.now() } }),
  config: gmailConfig,
  sent: ({ token, account, subject, recipients, sentAt }) => enqueue("register", { token, account, subject, recipients, sentAt }),
  self: ({ token, account }) => enqueue("self", { token, account }),
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const isUi = sender.url?.startsWith(chrome.runtime.getURL(""));
  const isGmail = sender.origin === "https://mail.google.com" || sender.url?.startsWith("https://mail.google.com/");
  const table = isUi ? fromUi : isGmail ? fromGmail : {};
  if (!Object.hasOwn(table, msg?.type)) return;
  Promise.resolve(table[msg.type](msg)).then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message }));
  return true;
});

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?full=1") });
});
const arm = async () => { if (!(await chrome.alarms.get("poll"))) chrome.alarms.create("poll", { periodInMinutes: 1 }); };
chrome.alarms.onAlarm.addListener(async () => { await autoConnect(); await poll(); });
chrome.runtime.onInstalled.addListener(async () => { arm(); await autoConnect(); });
chrome.runtime.onStartup.addListener(arm);
arm();

// לשונית ג'ימייל שהייתה פתוחה לפני ההתקנה או העדכון לא עונה — מכניסים אליה את התוסף בלי רענון
async function ensureTabs() {
  for (const { id: tabId } of await chrome.tabs.query({ url: "https://mail.google.com/*", status: "complete" })) {
    chrome.tabs.sendMessage(tabId, { type: "ping" }).catch(async () => {
      await chrome.scripting.insertCSS({ target: { tabId }, files: ["gmail.css"] });
      await chrome.scripting.executeScript({ target: { tabId }, files: ["gmail.js"] });
    }).catch(() => {});
  }
}
ensureTabs();
