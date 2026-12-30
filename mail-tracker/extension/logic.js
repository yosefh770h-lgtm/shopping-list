// פונקציות טהורות, משותפות לרקע ולחלון ונבדקות ב-tests/unit.mjs
export const DEFAULTS = { trackByDefault: true, notifyOpen: true, remindDays: 3, quietShabbat: true, footer: false };
export const DAY = 864e5;

// משישי 14:00 עד מוצאי שבת 21:00 לפי שעון המחשב — טווח רחב בכוונה, במקום לחשב זמנים לכל עיר
export function isShabbat(d = new Date()) {
  const day = d.getDay(), h = d.getHours();
  return (day === 5 && h >= 14) || (day === 6 && h < 21);
}

export function isLate(m, days, now = Date.now()) {
  return days > 0 && m.status !== "read" && now - Date.parse(m.sentAt) >= days * DAY;
}

// מה חדש מאז הבדיקה הקודמת. seen: { [token]: { read, reminded } }
export function diff(messages, seen, settings, now = Date.now()) {
  const opened = [], late = [], next = {};
  for (const m of messages) {
    const s = { read: false, reminded: false, ...seen[m.token] };
    if (m.status === "read" && !s.read) { s.read = true; opened.push(m); }
    if (isLate(m, settings.remindDays, now) && !s.reminded) { s.reminded = true; late.push(m); }
    next[m.token] = s;
  }
  return { opened, late, next };
}

export function who(m) {
  if (!m.recipients.length) return "נמען לא זוהה";
  return m.recipients.length === 1 ? m.recipients[0] : `${m.recipients[0]} ועוד ${m.recipients.length - 1}`;
}

export function normalizeBase(input) {
  const u = new URL(String(input).trim());
  if (u.protocol !== "https:" && u.hostname !== "localhost") throw new Error("https");
  let path = u.pathname.replace(/\/+$/, "");
  if (!path && u.hostname.endsWith(".supabase.co")) path = "/functions/v1/mail-tracker";
  return u.origin + path;
}

export function toCsv(messages) {
  const label = { read: "נפתח", maybe: "לא ודאי", none: "לא זוהתה פתיחה" };
  const cell = (v) => {
    v = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // שאקסל לא יריץ נוסחה מתוך נושא של מייל
    return '"' + v.replace(/"/g, '""') + '"';
  };
  const rows = [["נושא", "נמענים", "נשלח", "מצב", "מספר פתיחות", "פתיחה ראשונה", "פתיחה אחרונה"]];
  for (const m of messages) rows.push([m.subject, m.recipients.join("; "), m.sentAt, label[m.status], m.opens.length, m.opens[0]?.at, m.opens.at(-1)?.at]);
  return "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
