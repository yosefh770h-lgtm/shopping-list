import { DEFAULTS, isLate, normalizeBase, toCsv, who } from "./logic.js";

const $ = (s) => document.querySelector(s);
const call = async (type, data) => {
  const r = await chrome.runtime.sendMessage({ type, ...data });
  if (!r?.ok) throw new Error(r?.error || "server");
  return r.data;
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const time = (iso) => {
  const d = new Date(iso), today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString("he-IL", today ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
};
const ERR = {
  bad_key: "המפתח שגוי. צריך להעתיק אותו שוב מהתקנת השרת.",
  not_found: "השרת לא נמצא בכתובת הזו. כדאי לבדוק את הכתובת.",
  offline: "אין כרגע חיבור לשרת. הרשימה מעודכנת לבדיקה האחרונה.",
  permission: "בלי הרשאה לכתובת השרת אי אפשר להתחבר.",
  url: "הכתובת לא תקינה. היא צריכה להתחיל ב-https.",
};
const showError = (code) => { $("#error").hidden = !code; $("#error").textContent = code ? ERR[code] || "השרת לא ענה. אפשר לנסות שוב בעוד רגע." : ""; };

const full = new URLSearchParams(location.search).has("full");
document.body.classList.toggle("full", full);
$("#full").hidden = full;
let state, filter = "all", inSettings = false, open = new Set();

const tests = {
  all: () => true,
  read: (m) => m.status === "read",
  unread: (m) => m.status !== "read",
  late: (m) => isLate(m, state.settings.remindDays),
};

async function load() {
  const s = await chrome.storage.local.get(["base", "settings", "messages", "error", "checkedAt", "gmail", "accounts"]);
  state = { messages: [], ...s, settings: { ...DEFAULTS, ...s.settings } };
  render();
}

// בכל רגע מוצג חשבון אחד בלבד. פותחים על החשבון של לשונית הג'ימייל שממנה נפתח החלון
let account = null;
async function currentAccount() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true, url: "https://mail.google.com/*" });
  const r = tab && (await chrome.tabs.sendMessage(tab.id, { type: "ping" }).catch(() => null));
  return r?.account || (await chrome.storage.local.get("account")).account || null;
}
const mine = () => state.messages.filter((m) => m.account === account);

function render() {
  const on = !!state.base;
  $("#nav").hidden = !on; $("#setup").hidden = on;
  $("#list").hidden = !on || inSettings; $("#settings").hidden = !on || !inSettings;
  $("#toSettings").textContent = inSettings ? "חזרה לרשימה" : "הגדרות";
  $("#toSettings").setAttribute("aria-expanded", String(inSettings));
  if (!on) return;
  showError(state.error);
  for (const i of document.querySelectorAll("#settings [name]")) i.type === "checkbox" ? (i.checked = state.settings[i.name]) : (i.value = state.settings[i.name]);
  const names = [...new Set([...(state.accounts || []), ...state.messages.map((m) => m.account)])].sort();
  if (!names.includes(account)) account = names.find(Boolean) ?? names[0] ?? null;
  $("#who").hidden = !names.length;
  $("#account").replaceChildren(...names.map((n) => new Option(n || "חשבון לא זוהה", n, false, n === account)));
  const messages = mine();
  for (const b of document.querySelectorAll("#tabs button")) {
    b.querySelector("b").textContent = messages.filter(tests[b.dataset.f]).length;
    b.setAttribute("aria-pressed", String(b.dataset.f === filter));
  }
  const g = state.gmail?.state;
  $("#gmail").className = g === "no-button" || !g ? "bad" : "ok";
  $("#gmail").textContent = !g ? "ג׳ימייל עדיין לא זוהה. צריך לפתוח או לרענן את ג׳ימייל בדפדפן הזה."
    : g === "no-button" ? "ג׳ימייל זוהה, אבל לא נמצא כפתור השליחה. כדאי לשלוח צילום מסך לתיקון."
    : g === "ok" ? "✓ ג׳ימייל מחובר והמעקב מוכן." : "✓ ג׳ימייל מחובר. עכשיו לפתוח הודעה חדשה.";
  $("#checked").title = "גרסה " + chrome.runtime.getManifest().version;
  const q = $("#q").value.trim().toLowerCase();
  const list = messages.filter((m) => tests[filter](m) && (!q || (m.subject + " " + m.recipients.join(" ")).toLowerCase().includes(q)));
  $("#rows").replaceChildren(...list.map(row));
  $("#empty").hidden = !!list.length;
  $("#empty").textContent = messages.length ? "אין הודעות שמתאימות לסינון הזה." : "עדיין אין הודעות במעקב. ההודעה הבאה שתישלח מג׳ימייל תופיע כאן.";
  $("#checked").textContent = state.checkedAt ? `נבדק ב-${time(state.checkedAt)}` : "";
  $("#csv").disabled = !messages.length;
}

function row(m) {
  const li = el("li"), d = el("details"), s = el("summary");
  d.open = open.has(m.token);
  d.addEventListener("toggle", () => (d.open ? open.add(m.token) : open.delete(m.token)));
  const text = el("div", "text");
  text.append(el("strong", "", m.subject || "(ללא נושא)"), el("span", "", who(m)));
  const when = el("div", "when");
  const label = m.status === "read" ? (m.opens.length === 1 ? "נפתח פעם אחת" : `נפתח ${m.opens.length} פעמים`) : m.status === "maybe" ? "לא ודאי" : "לא נפתח";
  when.append(el("b", m.status, label), document.createTextNode(m.status === "read" ? time(m.opens.at(-1).at) : `נשלח ${time(m.sentAt)}`));
  s.append(el("span", "mark " + m.status, { read: "✓✓", maybe: "✓?", none: "✓" }[m.status]), text, when);

  const more = el("div", "more");
  more.append(el("p", "", `נשלח ${time(m.sentAt)} אל ${m.recipients.join(", ") || "נמען לא זוהה"}`));
  if (m.recipients.length > 1) more.append(el("p", "muted", "ההודעה נשלחה לכמה נמענים יחד, ולכן אי אפשר לדעת מי מהם פתח."));
  if (m.status === "maybe") more.append(el("p", "muted", "תוכנת הדואר או סורק טענו את ההודעה אוטומטית. זה לא מוכיח שמישהו קרא."));
  if (m.status === "none") more.append(el("p", "muted", "לא זוהתה פתיחה. ייתכן שההודעה נקראה עם תמונות חסומות."));
  if (m.opens.length) { const ol = el("ol"); for (const o of m.opens) ol.append(el("li", "", time(o.at) + (o.device ? ` · ${o.device}` : ""))); more.append(ol); }

  const acts = el("div", "acts");
  if (m.status !== "read" && m.recipients.length) {
    const b = el("button", "", "כתיבת תזכורת");
    b.onclick = () => chrome.tabs.create({ url: "https://mail.google.com/mail/?" + new URLSearchParams({
      view: "cm", fs: "1", to: m.recipients.join(","), su: "תזכורת: " + m.subject, body: "שלום וברכה,\n\nרציתי לוודא שהודעתי הקודמת הגיעה.\n\nתודה רבה" }) });
    acts.append(b);
  }
  const del = el("button", "danger", "מחיקה מהמעקב");
  del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "למחוק? לחיצה נוספת לאישור"; return; }
    del.disabled = true;
    try { await call("remove", { token: m.token }); } catch (e) { showError(e.message); del.disabled = false; }
  };
  acts.append(del); more.append(acts); d.append(s, more); li.append(d);
  return li;
}

$("#connect").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector("button");
  showError("");
  let base;
  try { base = normalizeBase(f.base.value); } catch { return showError("url"); }
  btn.disabled = true; btn.textContent = "מתחבר…";
  try {
    if (!(await chrome.permissions.request({ origins: [new URL(base).protocol + "//" + new URL(base).hostname + "/*"] }))) throw new Error("permission");
    await call("connect", { base, key: f.key.value });
    f.reset();
  } catch (err) { showError(err.message); }
  btn.disabled = false; btn.textContent = "חיבור";
};
$("#tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) { filter = b.dataset.f; render(); } };
$("#account").onchange = (e) => { account = e.target.value; chrome.storage.local.set({ account }); render(); };
$("#q").oninput = render;
$("#refresh").onclick = async (e) => { e.target.disabled = true; await call("refresh").catch(() => {}); e.target.disabled = false; };
$("#full").onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?full=1") }); window.close(); };
$("#toSettings").onclick = () => { inSettings = !inSettings; render(); };
$("#settings").onchange = (e) => { const i = e.target; call("settings", { settings: { [i.name]: i.type === "checkbox" ? i.checked : Number(i.value) } }); };
$("#disconnect").onclick = async () => { await call("disconnect"); inSettings = false; };
$("#csv").onclick = () => {
  const a = el("a"); a.href = URL.createObjectURL(new Blob([toCsv(mine())], { type: "text/csv;charset=utf-8" }));
  a.download = "מעקב-מיילים.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

chrome.storage.onChanged.addListener(load);
chrome.action.setBadgeText({ text: "" });
account = await currentAccount();
await load();
if (state.base) call("refresh").catch(() => {});
