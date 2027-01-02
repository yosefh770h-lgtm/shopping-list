// רץ בתוך ג'ימייל. מוסיף תמונת מעקב ברגע השליחה, מזהה צפייה של השולח עצמו, ומסמן ✓✓ ברשימת "נשלח".
// לא קורא את גוף ההודעה ולא שולח אותו: רק נושא, נמענים ושעה.
(() => {
  if (globalThis.__nikra) return; // הוזרק כבר ללשונית הזו
  globalThis.__nikra = true;
  document.querySelectorAll(".nikra-toggle, .nikra-mark").forEach((x) => x.remove()); // שאריות מגרסה קודמת
  const alive = () => !!chrome.runtime?.id; // אחרי עדכון התוסף, העותק הישן שבלשונית מפסיק לפעול
  let cfg = { base: "", trackByDefault: true, footer: false, messages: [] };
  // באיזה חשבון ג'ימייל הלשונית הזו. קבוע לכל חיי הדף
  let account = "";
  function findAccount() {
    if (account) return account;
    const btn = document.querySelector('a[href*="SignOutOptions"][aria-label*="@"]');
    // "נושא - me@example.com - Gmail": לוקחים את הכתובת האחרונה, כי גם בנושא יכולה להיות כתובת
    const found = (btn ? btn.getAttribute("aria-label") : document.title).match(/[^\s<>()",;:]+@[^\s<>()",;:]+\.[^\s<>()",;:]+/g)?.at(-1);
    if (found) { account = found.toLowerCase(); send({ type: "account", account }); }
    return account;
  }
  const choice = new WeakMap(); // כפתור מעקב לכל חלון כתיבה: תיבת כתיבה -> מופעל או לא
  const reported = new WeakSet();
  // כמה סימנים בלתי תלויים, כדי ששינוי אחד בג'ימייל לא ישבית את התוסף
  const SEND = [
    'div[role="button"].aoO',
    '.IZ .Up div > div[role="button"]:not([aria-haspopup="true"])',
    'div[role="button"][data-tooltip*="Ctrl-Enter"]', 'div[role="button"][data-tooltip*="Ctrl+Enter"]', 'div[role="button"][data-tooltip*="⌘Enter"]',
  ].join(", ");
  const EDITOR = '.Ap [g_editable="true"], [contenteditable="true"][g_editable="true"], div[contenteditable="true"][role="textbox"]';

  const send = (msg) => { try { return chrome.runtime.sendMessage(msg).catch(() => null); } catch { return Promise.resolve(null); } };
  const tokenOf = (src) => {
    if (!cfg.base) return null;
    const i = src.indexOf(cfg.base + "/p/");
    return i < 0 ? null : src.slice(i + cfg.base.length + 3).match(/^([\w-]{22})\.gif/)?.[1] ?? null;
  };
  const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  function composeOf(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const editor = n.querySelector(EDITOR);
      if (editor) return { root: n, editor };
    }
    return null;
  }

  const EMAIL = /[^\s<>",;:]+@[^\s<>",;:]+\.[^\s<>",;:]+/g;
  function recipientsOf({ root, editor }) {
    for (let n = root, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
      const found = new Set();
      for (const f of ["to", "cc", "bcc"]) {
        for (const box of n.querySelectorAll(`[name="${f}"]`)) {
          if (editor.contains(box)) continue;
          if (box.value) for (const e of box.value.match(EMAIL) || []) found.add(e.toLowerCase());
          for (const chip of box.querySelectorAll("[email], [data-hovercard-id]")) {
            const e = (chip.getAttribute("email") || chip.getAttribute("data-hovercard-id")).match(EMAIL)?.[0];
            if (e) found.add(e.toLowerCase());
          }
        }
      }
      if (found.size) return [...found];
      if (n.matches('[role="dialog"]')) break;
    }
    return [];
  }
  function subjectOf({ root }) {
    for (let n = root, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
      const s = n.querySelector('input[name="subjectbox"]');
      if (s) return s.value.trim();
      if (n.matches('[role="dialog"]')) break;
    }
    return document.querySelector("h2.hP")?.textContent.trim() || "";
  }

  const isOn = (editor) => choice.get(editor) ?? cfg.trackByDefault;

  // מכין את ההודעה לשליחה ומחזיר את מה שצריך לרשום, או null אם אין מעקב
  function prepare(button) {
    const c = composeOf(button);
    if (!c || !cfg.base) return null;
    let token = null;
    for (const img of c.editor.querySelectorAll("img")) {
      const t = tokenOf(img.src);
      if (!t) continue;
      // תמונה ישנה מתוך ציטוט: מוציאים, אחרת פתיחת התשובה תיספר להודעה הקודמת
      if (!img.closest(".gmail_quote")) token ??= t;
      img.remove();
    }
    c.editor.querySelectorAll("[data-nikra-footer]").forEach((x) => x.remove());
    if (!isOn(c.editor)) return null;
    token ??= newToken(); // ביטול שליחה ושליחה מחדש שומרים על אותו מזהה
    const quote = c.editor.querySelector(".gmail_quote");
    const add = (el) => (quote ? quote.before(el) : c.editor.append(el));
    if (cfg.footer) {
      const f = document.createElement("div");
      f.dataset.nikraFooter = "1";
      f.style.cssText = "color:#777;font-size:11px;margin-top:12px";
      f.textContent = "הודעה זו כוללת אישור קריאה.";
      add(f);
    }
    const img = document.createElement("img");
    img.alt = ""; img.width = 1; img.height = 1;
    img.src = `${cfg.base}/p/${token}.gif`;
    add(img);
    return { type: "sent", token, account: findAccount(), subject: subjectOf(c), recipients: recipientsOf(c) };
  }

  // בעכבר: מכינים בלחיצה, רושמים רק כשמשחררים על הכפתור
  let pending = null;
  document.addEventListener("mousedown", (e) => {
    if (!alive()) return;
    const b = e.button === 0 && e.target.closest?.(SEND);
    pending = b ? { b, data: prepare(b) } : null;
  }, true);
  document.addEventListener("mouseup", (e) => {
    if (pending?.data && pending.b.contains(e.target)) send({ ...pending.data, sentAt: new Date().toISOString() });
    pending = null;
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!alive() || e.repeat || e.isComposing) return;
    let b = null;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      for (let n = e.target; n && n !== document.body && !b; n = n.parentElement) b = n.querySelector?.(SEND);
    } else if (e.key === "Enter" || e.key === " ") b = e.target.closest?.(SEND);
    const data = b && prepare(b);
    if (data) send({ ...data, sentAt: new Date().toISOString() });
  }, true);

  function paint(btn, editor) {
    const on = !!cfg.base && isOn(editor);
    btn.setAttribute("aria-pressed", String(on));
    btn.title = !cfg.base ? "מעקב קריאה: צריך לחבר שרת בחלון התוסף" : on ? "מעקב קריאה פעיל — לחיצה לכיבוי בהודעה הזו" : "מעקב קריאה כבוי — לחיצה להפעלה";
    btn.disabled = !cfg.base;
  }
  function addToggles() {
    for (const s of document.querySelectorAll(SEND)) {
      const c = composeOf(s);
      if (!c) continue;
      let btn = c.root.querySelector(".nikra-toggle");
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button"; btn.className = "nikra-toggle"; btn.textContent = "✓✓";
        btn.setAttribute("aria-label", "מעקב קריאה");
        btn.addEventListener("click", (e) => {
          e.preventDefault(); e.stopPropagation();
          choice.set(c.editor, !isOn(c.editor)); paint(btn, c.editor);
        });
        (s.closest(".dC") || s).after(btn);
      }
      paint(btn, c.editor);
    }
  }

  // השולח פתח את ההודעה של עצמו: ג'ימייל טוען את התמונה, ומדווחים שזה לא הנמען
  function reportSelf() {
    for (const img of document.querySelectorAll("img[src]")) {
      if (reported.has(img)) continue;
      const t = tokenOf(img.src);
      if (!t || img.closest('[contenteditable="true"]')) continue;
      reported.add(img);
      send({ type: "self", token: t, account: findAccount() });
    }
  }

  function markRows() {
    const inSent = /#sent\b/.test(location.hash);
    for (const row of document.querySelectorAll("tr.zA")) {
      const subj = row.querySelector(".bog");
      if (!subj) continue;
      const old = row.querySelector(".nikra-mark");
      let m = null;
      if (inSent) {
        const own = (subj.querySelector("[data-thread-id]") || subj).textContent.trim();
        const mails = [...row.querySelectorAll("[email]")].map((x) => x.getAttribute("email").toLowerCase());
        const hits = cfg.messages.filter((x) => x.account === account && x.subject && x.subject === own && x.recipients.some((r) => mails.includes(r)));
        // כמה הודעות זהות במצבים שונים: עדיף לא לסמן מאשר לטעות
        if (hits.length && hits.every((x) => x.status === hits[0].status)) m = hits[0];
      }
      const state = m ? m.status : "";
      if ((old?.dataset.state || "") === state) continue;
      old?.remove();
      if (!m) continue;
      const el = document.createElement("span");
      el.className = "nikra-mark"; el.dataset.state = state;
      el.title = { read: "נפתח", maybe: "נטען אוטומטית, לא ודאי שנקרא", none: "עדיין לא זוהתה פתיחה" }[state];
      subj.before(el);
    }
  }

  // מצב הזיהוי מוצג בחלון התוסף: no-compose · ok · no-button
  let health = "";
  function reportHealth() {
    const now = !document.querySelector(EDITOR) ? "no-compose" : document.querySelector(".nikra-toggle") ? "ok" : "no-button";
    if (now === health || (now === "no-compose" && health === "ok")) return;
    health = now;
    send({ type: "health", state: now });
  }

  let queued = false;
  const scan = () => {
    if (queued || !alive()) return;
    queued = true;
    setTimeout(() => { queued = false; findAccount(); addToggles(); if (cfg.base) reportSelf(); markRows(); reportHealth(); }, 250);
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
  addEventListener("hashchange", scan);
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.type === "ping") return void reply({ account: findAccount() });
    if (m.type === "config") { const { type, ...c } = m; cfg = c; }
    else if (m.type === "marks") cfg.messages = m.messages;
    scan();
  });
  send({ type: "config" }).then((r) => { if (r?.ok) cfg = r.data; scan(); });
})();
