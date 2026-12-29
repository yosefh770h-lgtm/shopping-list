// 📧 מייל שבועי למשתמשים — Supabase Edge Function בשם email (שליחה דרך Resend).
// • הגדרה חד־פעמית ב-Supabase ← Edge Functions ← Secrets:
//     RESEND_API_KEY          · מפתח מ-resend.com ← API Keys (חובה)
//     RESEND_WEBHOOK_SECRET   · מ-resend.com ← Webhooks (לא חובה — בשביל "מייל חזר" ו"דווח כספאם")
// • מסד הנתונים "דופק" על הפונקציה כל 5 דקות (email_poke). היא שולחת מהשעה שנקבעה עד 23:00, בשישי ובערב חג עד שעה וחצי
//   לפני השקיעה, ובמוצאי שבת/חג — 72 דקות אחרי השקיעה. לא בשבת ולא ביום טוב, ולכל היותר X מיילים ביום (ברירת מחדל 70 — אותו חשבון Resend שולח גם את מיילי ההרשמה ושחזור הקוד, ולכן משאירים להם מקום במכסה) — כך כל משתמש מקבל בתורו, לכל היותר פעם בשבוע.
// • בכל מייל: קישור להסרה (גם "בלחיצה אחת" של ג'ימייל), "אהבתי", ומעקב פתיחה ולחיצה.
// • "Verify JWT" כבוי (מסד הנתונים, Resend ודף ההסרה קוראים לה בלי משתמש) — היא בודקת בעצמה מי מנהל.
import { createClient } from "npm:@supabase/supabase-js@2.117.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const enc = new TextEncoder();

const SB_URL = Deno.env.get("SUPABASE_URL") || "https://ygyfodxfbebnkwdcbjrp.supabase.co";
const FN_URL = SB_URL + "/functions/v1/email";
const SITE = "https://www.yamshopping.com";
const LOGO = SITE + "/logo.png";
const YESOD_LOGO = SITE + "/yesod/mail-logo.png?v=2"; // הלוגו של יסוד שביסוד (PNG, כי ג׳ימייל לא מציג SVG)
const IMG_RE = /^https:\/\/ygyfodxfbebnkwdcbjrp\.supabase\.co\/storage\/v1\/object\/public\/mail\/[A-Za-z0-9._-]{1,120}$/;
const LINK_RE = /^https:\/\/(www\.)?yamshopping\.com(\/[^\s"'<>]*)?$/;
// חוק התקשורת (סעיף 30א): בדבר פרסומת — המילה "פרסומת" בתחילת הנושא, ושם, מען ודרכי יצירת קשר של השולח
export const POSTAL = "";
export const adSubject = (s: string) => (/^\s*פרסומת/.test(s) ? s : "פרסומת: " + s);
// הבעלים: רק חשבון שסומן yam_owner ב-app_metadata (משתמש לא יכול לשנות app_metadata בעצמו — רק SQL/השרת). שום מייל לא כתוב בקוד כבעלים
// deno-lint-ignore no-explicit-any
const isOwnerUser = (u: any) => !!u && !!u.email_confirmed_at && (u.app_metadata?.yam_owner === true || u.app_metadata?.yam_owner === "true");
const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

export type Cfg = {
  auto: boolean; day_cap: number; month_cap: number; hour: number; minute: number; end_hour: number; draft_day: number; send_day: number;
  skip_empty: boolean; order: string; from_name: string; from_email: string; reply_to: string;
};
export const DEF: Cfg = {
  auto: false, day_cap: 70, month_cap: 2200, hour: 10, minute: 0, end_hour: 23, draft_day: 4, send_day: 0,
  skip_empty: true, order: "fair", from_name: "רשימת קניות", from_email: "news@yamshopping.com", reply_to: "info@yamshopping.com",
};
const num = (v: unknown, d: number, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export function cfgOf(v: Record<string, unknown> | null | undefined): Cfg {
  v = v || {};
  const em = (s: unknown, d: string) => (typeof s === "string" && /^[^\s@<>"]{1,64}@(?:[a-z0-9-]+\.)*yamshopping\.com$/i.test(s.trim()) ? s.trim() : d);
  return {
    auto: v.auto === true,
    day_cap: num(v.day_cap, DEF.day_cap, 1, 5000),
    month_cap: num(v.month_cap, DEF.month_cap, 1, 1000000),
    hour: num(v.hour, DEF.hour, 8, 21),
    minute: Math.floor(num(v.minute, 0, 0, 55) / 5) * 5,
    end_hour: Math.max(num(v.hour, DEF.hour, 8, 21) + 1, num(v.end_hour, DEF.end_hour, 9, 23)),
    draft_day: num(v.draft_day, DEF.draft_day, 0, 4),
    send_day: num(v.send_day, DEF.send_day, 0, 6), // 5 = שישי, 6 = מוצאי שבת
    skip_empty: v.skip_empty !== false,
    order: ["fair", "inactive", "active", "new"].includes(String(v.order)) ? String(v.order) : "fair",
    from_name: typeof v.from_name === "string" && v.from_name.trim() ? v.from_name.trim().replace(/[<>"\r\n]/g, "").slice(0, 60) : DEF.from_name,
    from_email: em(v.from_email, DEF.from_email),
    reply_to: em(v.reply_to, DEF.reply_to),
  };
}

// ---------- שעון ישראל, שבת וימים טובים ----------
const IL_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", weekday: "short", hour: "numeric", minute: "numeric", year: "numeric", month: "numeric", day: "numeric", hour12: false });
export function ilParts(d = new Date()) {
  const p = Object.fromEntries(IL_FMT
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), hour: Number(p.hour) % 24, min: Number(p.minute), ymd: `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}` };
}
const HEB_DAY = new Intl.DateTimeFormat("en-u-ca-hebrew", { timeZone: "Asia/Jerusalem", day: "numeric", month: "long" });
function hebDay(d: Date) {
  const p = Object.fromEntries(HEB_DAY.formatToParts(d).map((x) => [x.type, x.value]));
  return p.month + " " + Number(p.day);
}
// ימים טובים בארץ ישראל + תשעה באב (ערב היום הזה = כל יום שלפניו)
const YT = new Set(["Tishri 1", "Tishri 2", "Tishri 10", "Tishri 15", "Tishri 22", "Nisan 15", "Nisan 21", "Sivan 6", "Av 9"]);
// שקיעה בירושלים (נוסחת NOAA, דיוק של דקה־שתיים) — כ-Date ב-UTC, לתאריך האזרחי ymd
export function sunset(ymd: string): Date {
  const noon = new Date(ymd + "T12:00:00Z");
  const n = Math.floor((noon.getTime() - Date.UTC(noon.getUTCFullYear(), 0, 1)) / 864e5) + 1;
  const g = (2 * Math.PI / 365) * (n - 1), r = Math.PI / 180, lat = 31.778 * r, lon = 35.235;
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat) * Math.cos(dec)) - Math.tan(lat) * Math.tan(dec)) / r;
  return new Date(Date.UTC(noon.getUTCFullYear(), noon.getUTCMonth(), noon.getUTCDate()) + (720 - 4 * (lon - ha) - eq) * 6e4);
}
const holy = (ymd: string) => { const d = new Date(ymd + "T12:00:00Z"); return d.getUTCDay() === 6 ? "shabbat" : YT.has(hebDay(d)) ? "yomtov" : ""; };
const nextYmd = (ymd: string) => new Date(new Date(ymd + "T12:00:00Z").getTime() + 864e5).toISOString().slice(0, 10);
export const AFTER_MIN = 72, BEFORE_MIN = 90, LAST_HOUR = 23;
// מתי מותר לשלוח: מהשעה שנקבעה עד 23:00. לא בשבת וביום טוב עד 72 דקות אחרי השקיעה (מוצאי שבת — מותר),
// ובערב שבת וערב חג — עד שעה וחצי לפני השקיעה
// manual = המנהל לחץ "להתחיל לשלוח" / "להריץ עכשיו" — אז לא מחכים לשעת ההתחלה (רק לא לפני 08:00)
export function sendWindow(cfg: Cfg, d = new Date(), manual = false): string {
  const t = ilParts(d), today = holy(t.ymd), tomorrow = holy(nextYmd(t.ymd));
  const set = sunset(t.ymd).getTime(), now = d.getTime();
  if (today && now < set + AFTER_MIN * 6e4) return today;
  if (tomorrow && now >= set - BEFORE_MIN * 6e4) return tomorrow === "shabbat" ? "erev" : "erevyt";
  if (t.hour >= Math.min(LAST_HOUR, cfg.end_hour || LAST_HOUR)) return "late";
  if (today) return ""; // מוצאי שבת/חג — מותר עד שעת הסיום
  if (manual ? t.hour < 8 : t.hour * 60 + t.min < cfg.hour * 60 + (cfg.minute || 0)) return "early";
  return "";
}

// מתי הריצה האוטומטית הבאה שבאמת תשלח: הריצות הן כל 5 דקות (pg_cron '*/5 * * * *')
export function nextRun(cfg: Cfg, from = new Date()): Date | null {
  const step = 5 * 6e4, t = new Date(Math.floor(from.getTime() / step) * step + step);
  // קודם בקפיצות של שעה עד שנפתח חלון, ואז אחורה בצעדים של 5 דקות לרגע הראשון
  for (let i = 0; i < 24 * 9; i++, t.setTime(t.getTime() + 36e5)) {
    if (sendWindow(cfg, t)) continue;
    let b = t.getTime();
    for (let k = 0; k < 11 && b - step > from.getTime() && !sendWindow(cfg, new Date(b - step)); k++) b -= step;
    return new Date(b);
  }
  return null;
}

// ---------- בניית המייל ----------
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
// שורה שמתחילה ב-"~" יוצאת באותיות קטנות (הערות, תנאים)
const para = (s: string) => s.split(/\r?\n/).map((l) => /^~\s*/.test(l) ? `<span style="font-size:13px;line-height:1.6;color:#5b6370">${esc(l.replace(/^~\s*/, ""))}</span>` : esc(l)).join("<br>");
const plain = (s: string) => s.replace(/^~\s*/gm, "");
export type Item = { title?: string; text?: string; image?: string; images?: string[]; link?: string };
export const MAX_IMGS = 6;
export type Campaign = { id?: string; subject: string; preheader?: string; intro?: string; items?: Item[]; outro?: string; cta?: string };
export function cleanItems(items: unknown): Item[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 8).map((x) => {
    const i = (x || {}) as Record<string, unknown>;
    return {
      title: String(i.title || "").slice(0, 120), text: String(i.text || "").slice(0, 1500),
      // כמה צילומי מסך לכל חידוש (images), ותמיכה במיילים ישנים עם תמונה אחת (image)
      images: [...new Set([i.image, ...(Array.isArray(i.images) ? i.images : [])].filter((u): u is string => typeof u === "string" && IMG_RE.test(u)))].slice(0, MAX_IMGS),
      link: typeof i.link === "string" && LINK_RE.test(i.link.trim()) ? i.link.trim() : "",
    };
  }).filter((i) => i.title || i.text || i.images.length);
}
export function linkFor(c: Campaign, n: number) {
  const items = cleanItems(c.items);
  const it = n > 0 ? items[n - 1] : null;
  const u = new URL(it?.link || SITE + "/");
  if (!u.searchParams.has("src")) u.searchParams.set("src", "mail");
  return u.toString();
}
// תאריך עברי באותיות (כ"א בחשוון תשפ"ז)
function gem(n: number) {
  const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"], hund = ["", "ק", "ר", "ש", "ת", "תק", "תר", "תש", "תת", "תתק"];
  let r = hund[Math.floor(n / 100)] + tens[Math.floor((n % 100) / 10)] + ones[n % 10];
  r = r.replace("יה", "טו").replace("יו", "טז");
  return r.length > 1 ? r.slice(0, -1) + '"' + r.slice(-1) : r + "'";
}
// פרשת השבוע בארץ ישראל, לשבת ymd (שבת בלבד; "" בשבת של חג או חול המועד)
const P1 = ["בראשית", "נח", "לך לך", "וירא", "חיי שרה", "תולדות", "ויצא", "וישלח", "וישב", "מקץ", "ויגש", "ויחי", "שמות", "וארא", "בא", "בשלח", "יתרו", "משפטים", "תרומה", "תצוה", "כי תשא", "ויקהל", "פקודי", "ויקרא", "צו", "שמיני", "תזריע", "מצורע", "אחרי מות", "קדושים", "אמור", "בהר", "בחוקותי"];
const P2 = ["במדבר", "נשא", "בהעלותך", "שלח", "קרח", "חוקת", "בלק", "פינחס", "מטות", "מסעי"];
const P3 = ["דברים", "ואתחנן", "עקב", "ראה", "שופטים", "כי תצא", "כי תבוא", "נצבים"];
const HEB_MD = new Intl.DateTimeFormat("en-u-ca-hebrew", { timeZone: "UTC", day: "numeric", month: "long" });
function hebMD(ymd: string) {
  const p = Object.fromEntries(HEB_MD.formatToParts(new Date(ymd + "T12:00:00Z")).map((x) => [x.type, x.value]));
  return { m: String(p.month), d: Number(p.day) };
}
const addDays = (ymd: string, n: number) => new Date(new Date(ymd + "T12:00:00Z").getTime() + n * 864e5).toISOString().slice(0, 10);
// מחלקים את הפרשות לשבתות שבין עוגנים קבועים, ומחברים פרשות כפולות לפי סדר קבוע עד שהמספר מתאים
function fit(names: string[], slots: number, pairs: string[]) {
  const out = names.slice();
  for (const a of pairs) {
    if (out.length <= slots) break;
    const i = out.indexOf(a);
    if (i >= 0 && i + 1 < out.length) out.splice(i, 2, a + "-" + out[i + 1]);
  }
  return out;
}
const parshaCache = new Map<string, string>();
export function parsha(ymd: string): string {
  if (parshaCache.has(ymd)) return parshaCache.get(ymd)!;
  let r = "";
  const h = hebMD(ymd);
  const rhDow = (d: string) => { let x = d; while (!(hebMD(x).m === "Tishri" && hebMD(x).d === 1)) x = addDays(x, -1); return new Date(x + "T12:00:00Z").getUTCDay(); };
  if (h.m === "Tishri" && h.d <= 22) {
    if (h.d >= 3 && h.d <= 9) r = [1, 2].includes(rhDow(ymd)) ? "וילך" : "האזינו";
    else if (h.d >= 11 && h.d <= 14) r = "האזינו";
  } else {
    // שמיני עצרת שלפני השבת הזאת, וראש השנה שאחריה
    let st = ymd; while (!(hebMD(st).m === "Tishri" && hebMD(st).d === 22)) st = addDays(st, -1);
    const sats: { ymd: string; m: string; d: number }[] = [];
    let x = addDays(st, (6 - new Date(st + "T12:00:00Z").getUTCDay() + 7) % 7 || 7);
    for (let out = false; ; x = addDays(x, 7)) { const k = hebMD(x); if (k.m !== "Tishri") out = true; else if (out) break; sats.push({ ymd: x, ...k }); }
    let rhd = addDays(sats[sats.length - 1].ymd, 1); while (!(hebMD(rhd).m === "Tishri" && hebMD(rhd).d === 1)) rhd = addDays(rhd, 1);
    const nextRh = new Date(rhd + "T12:00:00Z").getUTCDay();
    const holiday = (k: { m: string; d: number }) => (k.m === "Nisan" && k.d >= 15 && k.d <= 21) || (k.m === "Sivan" && k.d === 6);
    const ok = sats.filter((k) => !holiday(k));
    const iDev = ok.findLastIndex((k) => k.m === "Tamuz" || (k.m === "Av" && k.d <= 9));
    // שנה פשוטה: ויקהל-פקודי נפרדות רק כשצריך פחות חיבורים ופסח לא חל בשבת; כשפסח בשבת — בהר ובחוקותי נפרדות
    const leap = sats.some((k) => k.m === "Adar I"), pesachShabbat = sats.some((k) => k.m === "Nisan" && k.d === 15);
    const order = leap || pesachShabbat ? ["מטות", "ויקהל", "תזריע", "אחרי מות", "בהר", "חוקת"] : ["מטות", "תזריע", "אחרי מות", "בהר", "ויקהל", "חוקת"];
    const names = [...fit([...P1, ...P2], iDev, order), ...P3];
    if (![1, 2].includes(nextRh)) names[names.length - 1] = "נצבים-וילך";
    const i = ok.findIndex((k) => k.ymd === ymd);
    r = i >= 0 && names.length === ok.length ? names[i] : "";
  }
  parshaCache.set(ymd, r);
  return r;
}
export function dateLine(d = new Date()) {
  const t = ilParts(d);
  // במוצאי שבת (אחרי השקיעה) — כבר היום העברי הבא
  const night = t.day === 6 && d.getTime() >= sunset(t.ymd).getTime();
  const hd = night ? new Date(d.getTime() + 864e5) : d;
  const p = Object.fromEntries(new Intl.DateTimeFormat("he-u-ca-hebrew", { timeZone: "Asia/Jerusalem", weekday: "long", day: "numeric", month: "long", year: "numeric" }).formatToParts(hd).map((x) => [x.type, x.value]));
  const civ = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "long", year: "numeric" }).format(d);
  const heb = `${gem(Number(p.day))} ב${p.month} ${gem(Number(p.year) % 1000)}`;
  let day = String(p.weekday);
  if (night) { const pr = parsha(t.ymd); day = "מוצאי שבת קודש" + (pr ? " פרשת " + pr : ""); }
  else if (t.day === 5) { const pr = parsha(addDays(t.ymd, 1)); day = "ערב שבת קודש" + (pr ? " פרשת " + pr : ""); }
  return `${day}, ${heb} · ${civ}`;
}
const FONT = "'Segoe UI',Arial,Helvetica,sans-serif";
// קישורים קבועים בתחתית המייל השבועי (g=...) — רק דפים שלנו, דרך מעקב הלחיצות
export const QUICK: Record<string, { label: string; icon: string; path: string }> = {
  list: { label: "הרשימה שלי", icon: "📝", path: "/?tab=list" },
  prices: { label: "השוואת מחירים", icon: "🔎", path: "/?tab=prices" },
  stores: { label: "חנויות לידי", icon: "🏪", path: "/?tab=stores" },
  sal: { label: "הסל הזול בעיר", icon: "🧺", path: "/sal-zol-hashavua.html" },
  apk: { label: "האפליקציה לאנדרואיד", icon: "📱", path: "/?apk" },
  offapk: { label: "רשימת קניות אופליין", icon: "📴", path: "/?offapk" },
};
// הגרסאות של האפליקציות — מהאתר (download/app-version.json, offline-version.json, next-version.json = מה בגרסה הבאה), פעם אחת לכל ריצה
export type Apps = { app?: string; off?: string; next?: { version: string; notes: string[] } };
let appsCache: Promise<Apps> | null = null;
export function appsInfo(): Promise<Apps> {
  const ver = async (f: string) => {
    try {
      const r = await fetch(`${SITE}/download/${f}?t=${Date.now()}`, { signal: AbortSignal.timeout(8000), headers: { "Cache-Control": "no-cache" } });
      const v = r.ok ? String((await r.json())?.version || "") : "";
      return /^\d{1,3}(\.\d{1,3}){0,3}$/.test(v) ? v : undefined;
    } catch { return undefined; }
  };
  const next = async () => {
    try {
      const r = await fetch(`${SITE}/download/next-version.json?t=${Date.now()}`, { signal: AbortSignal.timeout(8000), headers: { "Cache-Control": "no-cache" } });
      const a = r.ok ? appVerOf(await r.json()) : null;
      return a && a.notes.length ? { version: a.version, notes: a.notes.slice(0, 4) } : undefined;
    } catch { return undefined; }
  };
  return appsCache ||= Promise.all([ver("app-version.json"), ver("offline-version.json"), next()]).then(([app, off, nx]) => {
    // "בקרוב" רק כשהגרסה הבאה עוד לא יצאה
    const newer = !!nx && !!app && nx.version.split(".").map(Number).reduce((d, n, i) => d || n - (Number(app.split(".")[i]) || 0), 0) > 0;
    return { app, off, next: newer || (nx && !app) ? nx : undefined };
  });
}
export function quickLink(g: string) {
  const q = QUICK[g];
  if (!q) return "";
  const u = new URL(SITE + q.path);
  u.searchParams.set("src", "mail");
  return u.toString();
}
// kind "app" = מייל על גרסה חדשה לאפליקציה (רק למי שביקש לעקוב): בלי הסל השבועי והקישורים, והסרה = הפסקת המעקב
export type RenderOpts = { kind?: "weekly" | "app"; unf?: string; apps?: Apps };
export function render(c: Campaign, token: string, name: string, when = new Date(), o: RenderOpts = {}) {
  const app = o.kind === "app";
  const items = cleanItems(c.items);
  const t = encodeURIComponent(token);
  const click = (n: number) => `${FN_URL}?c=${t}&n=${n}`;
  const go = (g: string) => `${FN_URL}?c=${t}&g=${g}`;
  const page = (a: string) => `${SITE}/mail.html?t=${t}&a=${a}`;
  const unsub = app ? `${SITE}/?appunf=${encodeURIComponent(o.unf || "")}` : page("unsub");
  const main = app ? click(1) : click(0);
  const hi = name ? `שלום ${esc(name.slice(0, 40))},` : "שלום רב,";
  const NAVY = "#1e3a5f", INK = "#1d2939", MUTED = "#667085", LINE = "#e4e7ec";
  const txt = `font-family:${FONT};font-size:15px;line-height:1.75;color:${INK}`;
  const blocks = items.map((it, i) => {
    const ims = it.images || [];
    const one = (u: string, w: number) => `<a href="${click(i + 1)}" style="text-decoration:none"><img src="${esc(u)}" alt="${esc(it.title || "")}" width="${w}" style="display:block;width:100%;max-width:${w}px;height:auto;border:1px solid ${LINE};border-radius:10px"></a>`;
    let img = "";
    if (ims.length === 1) img = `<tr><td colspan="2" style="padding:14px 0 0">${one(ims[0], 504)}</td></tr>`;
    else if (ims.length > 1) {
      const rows: string[] = [];
      for (let k = 0; k < ims.length; k += 2) {
        rows.push(`<tr><td width="50%" valign="top" style="width:50%;padding:0 0 10px 5px">${one(ims[k], 247)}</td><td width="50%" valign="top" style="width:50%;padding:0 5px 10px 0">${ims[k + 1] ? one(ims[k + 1], 247) : "&nbsp;"}</td></tr>`);
      }
      img = `<tr><td colspan="2" style="padding:14px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl">${rows.join("")}</table></td></tr>`;
    }
    const badge = items.length > 1 ? `<td width="40" valign="top" style="width:40px;padding:2px 0 0 12px"><div style="width:30px;height:30px;line-height:30px;border-radius:15px;background:#e8eef6;color:${NAVY};font-family:${FONT};font-size:14px;font-weight:700;text-align:center">${i + 1}</div></td>` : "";
    const more = it.link ? `<div style="padding:10px 0 0"><a href="${click(i + 1)}" style="font-family:${FONT};font-size:14px;font-weight:700;color:${NAVY};text-decoration:none">לפרטים נוספים &larr;</a></div>` : "";
    return `<tr><td style="padding:0 0 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="background:#ffffff;border:1px solid ${LINE};border-radius:12px"><tr><td style="padding:20px 22px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr>${badge}<td valign="top" style="text-align:right">
${it.title ? `<div style="font-family:${FONT};font-size:17px;line-height:1.45;font-weight:700;color:#101828;padding:0 0 6px">${esc(it.title)}</div>` : ""}
${it.text ? `<div style="${txt}">${para(it.text)}</div>` : ""}${more}
</td></tr>${img}</table>
</td></tr></table></td></tr>`;
  }).join("");
  // 🧺 הסל הזול השבוע — אותו דף ציבורי של האתר (sal-zol-hashavua.html): כל אחד בוחר את העיר שלו שם
  const sal = app ? "" : `<tr><td style="padding:4px 0 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="background:#eaf5f0;border:1px solid #cfe8dc;border-radius:12px"><tr>
<td valign="middle" style="padding:20px 22px;text-align:right">
<div style="font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:.3px;color:#1b7d65;padding:0 0 4px">כל שבוע מחדש</div>
<div style="font-family:${FONT};font-size:17px;line-height:1.45;font-weight:700;color:#101828;padding:0 0 4px">🧺 איפה הסל הכי זול השבוע בעיר שלך?</div>
<div style="font-family:${FONT};font-size:14px;line-height:1.65;color:#344054;padding:0 0 12px">אותם מוצרים בדיוק בכל החנויות, לפי מחיר המדף הרגיל. בוחרים עיר ורואים את החנויות הזולות.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr><td style="background:#1b7d65;border-radius:8px;mso-padding-alt:10px 20px"><a href="${go("sal")}" style="display:inline-block;padding:10px 20px;font-family:${FONT};font-size:14px;font-weight:700;color:#ffffff;text-decoration:none">לבדיקת הסל בעיר שלי</a></td></tr></table>
</td></tr></table></td></tr>`;
  // 📱 האפליקציות: באיזו גרסה הן, ושיש גם אפליקציה בלי אינטרנט בכלל
  const av = o.apps || {};
  const appRow = (g: string, title: string, ver: string | undefined, line: string, pts: string[], last = false) => `<tr><td valign="top" width="44" style="width:44px;padding:${last ? "14px 0 0" : "0"};font-size:26px;line-height:32px">${QUICK[g].icon}</td><td valign="top" style="text-align:right;padding:${last ? "14px 0 0" : "0"}">
<div style="font-family:${FONT};font-size:15px;line-height:1.5;font-weight:700;color:#101828">${title}${ver ? ` <span style="display:inline-block;background:#e8eef6;color:${NAVY};border-radius:20px;padding:1px 9px;font-size:12px;font-weight:700">גרסה ${esc(ver)}</span>` : ""}</div>
<div style="font-family:${FONT};font-size:14px;line-height:1.6;color:#344054;padding:2px 0 4px">${line}</div>
${pts.map((x) => `<div style="font-family:${FONT};font-size:14px;line-height:1.65;color:#344054">✓ ${x}</div>`).join("")}
<div style="padding:6px 0 0"><a href="${go(g)}" style="font-family:${FONT};font-size:14px;color:${NAVY};font-weight:700;text-decoration:none">להורדה &larr;</a></div></td></tr>`;
  const apps = app ? "" : `<tr><td style="padding:0 0 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="background:#ffffff;border:1px solid ${LINE};border-radius:12px"><tr><td style="padding:20px 22px">
<div style="font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:.3px;color:${MUTED};padding:0 0 10px">האפליקציות שלנו</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl">
${appRow("apk", "האפליקציה לאנדרואיד", av.app, "כל מה שיש באתר, ישר מהטלפון, ועוד כמה דברים שיש רק באפליקציה:", [
    "וידג'ט במסך הבית: רואים מה עוד צריך לקנות בלי לפתוח את האפליקציה",
    "התראה על מבצע חדש בסניפים שבחרתם, גם כשהאפליקציה סגורה",
    "אומרים \"חלב ביצים לחם\" ושלושת המוצרים נכנסים לרשימה",
  ])}
${appRow("offapk", "רשימת קניות אופליין", av.off, "אפליקציה נפרדת שעובדת בלי אינטרנט בכלל, ומתאימה גם לטלפון כשר:", [
    "אין בה הרשאת אינטרנט, כך שאי אפשר להגיע ממנה לשום אתר",
    "מסתנכרנת עם הטלפון או המחשב של המשפחה בבלוטות', בקוד QR או בקוד שיתוף",
    "לוח עברי ודף יומי, גם בלי חיבור",
  ], true)}
</table>${av.next ? `
<div style="margin:16px 0 0;padding:14px 16px;background:#fff8e6;border:1px solid #f5e1a8;border-radius:10px;text-align:right">
<div style="font-family:${FONT};font-size:14px;font-weight:700;color:#7a5b00;padding:0 0 4px">🔜 בקרוב בגרסה ${esc(av.next.version)} של האפליקציה</div>
${av.next.notes.map((x) => `<div style="font-family:${FONT};font-size:14px;line-height:1.65;color:#344054">• ${esc(x)}</div>`).join("")}
</div>` : ""}
</td></tr></table></td></tr>
<tr><td style="padding:0 0 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="background:#eef3fb;border:1px solid #d6e2f3;border-radius:12px"><tr><td style="padding:20px 22px;text-align:right">
<div style="font-family:${FONT};font-size:17px;line-height:1.45;font-weight:700;color:#101828;padding:0 0 4px">💡 יש לכם רעיון, בקשה או הערה?</div>
<div style="font-family:${FONT};font-size:14px;line-height:1.65;color:#344054;padding:0 0 12px">אנחנו בונים את רשימת קניות יחד איתכם. ספרו לנו מה להוסיף או מה לשנות, נשמח לשמוע את חוות דעתכם. אפשר גם פשוט להשיב למייל הזה.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr><td style="background:${NAVY};border-radius:8px;mso-padding-alt:10px 20px"><a href="mailto:info@yamshopping.com?subject=${encodeURIComponent("הצעה לרשימת קניות")}" style="display:inline-block;padding:10px 20px;font-family:${FONT};font-size:14px;font-weight:700;color:#ffffff;text-decoration:none">לשליחת הצעה</a></td></tr></table>
</td></tr></table></td></tr>`;
  const quick = app ? "" : `<tr><td class="px" style="padding:6px 28px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr>
${["list", "prices", "stores"].map((g) => `<td width="33%" align="center" valign="top" style="width:33%;padding:0 4px"><a href="${go(g)}" style="display:block;background:#ffffff;border:1px solid ${LINE};border-radius:10px;padding:12px 4px;font-family:${FONT};font-size:13px;font-weight:700;color:${NAVY};text-decoration:none"><span style="font-size:20px;line-height:28px">${QUICK[g].icon}</span><br>${QUICK[g].label}</a></td>`).join("")}
</tr></table></td></tr>`;
  const why = app ? "הודעה זו נשלחה אליך מפני שביקשת לקבל עדכון על גרסאות חדשות של האפליקציה לאנדרואיד."
    : "הודעה זו נשלחה אליך מפני שנרשמת לאתר רשימת קניות. אנו שולחים עדכון אחד בשבוע לכל היותר.";
  const unsubLabel = app ? "הפסקת המעקב אחרי עדכוני האפליקציה" : "להסרה מרשימת התפוצה לחצו כאן";
  const html = `<!doctype html>
<html lang="he" dir="rtl" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.subject)}</title>
<style>
body{margin:0!important;padding:0!important;width:100%!important;background:#eef2f6}
a{color:${NAVY}}
@media only screen and (max-width:620px){.wrap{width:100%!important}.px{padding-left:16px!important;padding-right:16px!important}.h1{font-size:22px!important}.btn a{display:block!important}}
</style>
</head>
<body style="margin:0;padding:0;background:#eef2f6;direction:rtl">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${esc(c.preheader || "")}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef2f6" dir="rtl"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="width:600px;max-width:600px">
<tr><td class="px" style="background:${NAVY};border-radius:14px 14px 0 0;padding:20px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr>
<td style="text-align:right;vertical-align:middle"><a href="${main}" style="text-decoration:none"><img src="${LOGO}" width="40" height="40" alt="רשימת קניות" style="display:inline-block;vertical-align:middle;border:2px solid #ffffff;border-radius:50%;background:#ffffff"><span style="font-family:${FONT};font-size:19px;font-weight:700;color:#ffffff;vertical-align:middle;padding-right:10px">רשימת קניות</span></a></td>
<td style="text-align:left;vertical-align:middle;font-family:${FONT};font-size:12px;font-weight:700;color:#c7d4e4;white-space:nowrap">${app ? "עדכון לאפליקציה" : "העדכון השבועי"}</td>
</tr></table></td></tr>
<tr><td class="px" style="background:#ffffff;padding:28px 28px 22px;text-align:right">
<div style="font-family:${FONT};font-size:12.5px;color:${MUTED};padding:0 0 10px">${esc(dateLine(when))}</div>
<div class="h1" style="font-family:${FONT};font-size:25px;line-height:1.35;font-weight:800;color:#101828;padding:0 0 16px">${esc(c.subject || "עדכונים מרשימת קניות")}</div>
<div style="${txt};padding:0 0 4px">${hi}</div>
${c.intro ? `<div style="${txt}">${para(c.intro)}</div>` : ""}
</td></tr>
<tr><td class="px" style="background:#f6f8fb;border-top:1px solid ${LINE};padding:20px 28px 6px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl">${blocks}${sal}${apps}</table>
</td></tr>
<tr><td class="px" style="background:#ffffff;border-top:1px solid ${LINE};padding:24px 28px 26px;text-align:right">
${c.outro ? `<div style="${txt};padding:0 0 18px">${para(c.outro)}</div>` : ""}
<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr><td align="center" style="background:${NAVY};border-radius:10px;mso-padding-alt:14px 32px"><a href="${main}" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;text-align:center">${esc(c.cta || "לכניסה לאתר")}</a></td></tr></table>
<div style="${txt};padding:22px 0 0">בברכה,<br><strong style="color:#101828">צוות רשימת קניות</strong></div>
</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 14px 14px;font-size:0;line-height:0;height:6px">&nbsp;</td></tr>
${quick}
<tr><td class="px" style="padding:14px 28px 0;text-align:center;font-family:${FONT};font-size:13.5px;line-height:1.7;color:#344054">
${app ? "תודה שבחרת באפליקציה של רשימת קניות! " : `העדכון היה מועיל? <a href="${page("like")}" style="color:${NAVY};font-weight:700;text-decoration:underline">כן, תודה</a> &nbsp;·&nbsp; `}שאלות והצעות: משיבים למייל זה או כותבים ל-<a href="mailto:info@yamshopping.com" style="color:${NAVY};text-decoration:underline">info@yamshopping.com</a>
</td></tr>
<tr><td class="px" style="padding:16px 28px 8px;text-align:center;font-family:${FONT};font-size:12px;line-height:1.8;color:#7a8594">
${why}<br>
<a href="${unsub}" style="color:#475467;font-weight:700;text-decoration:underline">${unsubLabel}</a> &nbsp;·&nbsp; <a href="${SITE}/privacy.html" style="color:#7a8594;text-decoration:underline">מדיניות פרטיות</a><br>
השולח: רשימת קניות${POSTAL ? ` · ${esc(POSTAL)}` : ""} · info@yamshopping.com · www.yamshopping.com<br>
© ${when.getFullYear()} YAMSHOPPING · כל הזכויות שמורות
</td></tr>
</table></td></tr></table>
<img src="${FN_URL}?o=${t}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0">
</body></html>`;
  const text = [dateLine(when), "", name ? `שלום ${name.slice(0, 40)},` : "שלום רב,", c.intro || "",
    ...items.map((i, k) => [(items.length > 1 ? `${k + 1}. ` : "") + (i.title || ""), plain(i.text || "")].filter(Boolean).join("\n")),
    app ? undefined : `🧺 איפה הסל הכי זול השבוע בעיר שלך? ${quickLink("sal")}`,
    app ? undefined : `📱 האפליקציה לאנדרואיד${av.app ? ` (גרסה ${av.app})` : ""}: וידג'ט במסך הבית, התראות על מבצעים, והוספה בקול. ${quickLink("apk")}\n📴 רשימת קניות אופליין${av.off ? ` (גרסה ${av.off})` : ""}: בלי אינטרנט בכלל, גם בטלפון כשר. סנכרון בבלוטות', QR או קוד שיתוף. ${quickLink("offapk")}`,
    app || !av.next ? undefined : `🔜 בקרוב בגרסה ${av.next.version}:\n${av.next.notes.map((x) => "• " + x).join("\n")}`,
    app ? undefined : "💡 יש לכם רעיון, בקשה או הערה? ספרו לנו מה להוסיף או לשנות, נשמח לשמוע את חוות דעתכם. אפשר פשוט להשיב למייל הזה.",
    plain(c.outro || ""), `${c.cta || "לכניסה לאתר"}: ${app ? linkFor(c, 1) : SITE + "/?src=mail"}`, "בברכה,\nצוות רשימת קניות\nwww.yamshopping.com",
    "שאלות והערות: אפשר להשיב למייל זה או לכתוב ל-info@yamshopping.com", why,
    `השולח: רשימת קניות${POSTAL ? ` · ${POSTAL}` : ""} · info@yamshopping.com`,
    `${unsubLabel.replace(" לחצו כאן", "")}: ${unsub}`].filter((x) => x !== undefined).join("\n\n").replace(/\n{3,}/g, "\n\n");
  return { html, text };
}

// ---------- 🚨 התראות חריגות לצוות במייל ----------
// שבת ויום טוב: מהשקיעה בערב (פחות שעה וחצי, כמו המייל השבועי) עד 72 דקות אחרי השקיעה למחרת
export function holyNow(d = new Date()): boolean {
  const t = ilParts(d), today = holy(t.ymd), tomorrow = holy(nextYmd(t.ymd));
  const set = sunset(t.ymd).getTime(), now = d.getTime();
  return (!!today && now < set + AFTER_MIN * 6e4) || (!!tomorrow && now >= set - BEFORE_MIN * 6e4);
}
const escHtml = (x: string) => x.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
export function staffAlertMail(a: { title: string; body: string; url: string; at: string }) {
  const link = SITE + (a.url && a.url.startsWith("/") ? a.url : "/#admin-sysalerts");
  const when = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(new Date(a.at));
  const text = `${a.title}\n\n${a.body}\n\nמתי: ${when}\n\nלפרטים בבק אופיס: ${link}\n\n— התראה אוטומטית מהמערכת של רשימת קניות (נשלחת רק למנהלים)`;
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#222;max-width:560px">` +
    `<h2 style="margin:0 0 12px;font-size:20px">${escHtml(a.title)}</h2><p style="margin:0 0 12px">${escHtml(a.body)}</p>` +
    `<p style="margin:0 0 16px;color:#666">מתי: ${escHtml(when)}</p>` +
    `<p><a href="${escHtml(link)}" style="background:#2e7d32;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">לבק אופיס</a></p>` +
    `<p style="color:#888;font-size:13px;margin-top:24px">התראה אוטומטית מהמערכת של רשימת קניות. נשלחת רק למנהלים.</p></div>`;
  return { subject: "🚨 " + a.title.replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 110), html, text };
}
// deno-lint-ignore no-explicit-any
async function staffAlertMails(admin: any, key: string): Promise<string> {
  const { data: rows } = await admin.from("staff_alert_log").select("id,at,title,body,url").is("mailed_at", null)
    .gt("at", new Date(Date.now() - 2 * 864e5).toISOString()).order("id").limit(10);
  if (!rows?.length) return "";
  const { data: to } = await admin.rpc("staff_alert_emails");
  const rcpt = ((to || []) as unknown[]).map((x) => String(x)).filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)).slice(0, 10);
  if (!rcpt.length) { await admin.from("staff_alert_log").update({ mailed_at: new Date().toISOString(), mail_err: "אין מייל למנהלים" }).in("id", rows.map((r: { id: number }) => r.id)); return "alerts: no admin email"; }
  let n = 0;
  for (const a of rows) {
    const m = staffAlertMail(a);
    try {
      await resendBatch(key, rcpt.map((e) => ({ from: "רשימת קניות - התראות <alerts@yamshopping.com>", to: [e], reply_to: "info@yamshopping.com", ...m })), "alert-" + a.id);
      await admin.from("staff_alert_log").update({ mailed_at: new Date().toISOString(), mail_err: "" }).eq("id", a.id);
      n++;
    } catch (e) {
      await admin.from("staff_alert_log").update({ mail_err: String((e as Error).message).slice(0, 300) }).eq("id", a.id);
    }
  }
  return "alerts mailed: " + n;
}

// ---------- Resend ----------
// deno-lint-ignore no-explicit-any
type Admin = any;
async function resendBatch(key: string, mails: Record<string, unknown>[], idem: string) {
  const r = await fetch("https://api.resend.com/emails/batch", {
    method: "POST", signal: AbortSignal.timeout(60000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Idempotency-Key": idem },
    body: JSON.stringify(mails),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`resend ${r.status}: ${String(d?.message || d?.name || "").slice(0, 200)}`);
  return (Array.isArray(d?.data) ? d.data : []) as { id: string }[];
}
function mailFor(cfg: Cfg, c: Campaign, s: { token: string; email: string; name: string }, apps: Apps, test = false) {
  const { html, text } = render(c, s.token, s.name, new Date(), { apps });
  return {
    from: `${cfg.from_name} <${cfg.from_email}>`, to: [s.email], reply_to: cfg.reply_to,
    subject: (test ? "[ניסיון] " : "") + adSubject(c.subject || "מה חדש ברשימת קניות"), html, text,
    headers: {
      "List-Unsubscribe": `<${FN_URL}?lu=${encodeURIComponent(s.token)}>, <mailto:${cfg.reply_to}?subject=unsubscribe>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// ---------- 🤖 גרסה חדשה לאפליקציה לאנדרואיד — מייל רק למי שלחץ "לעקוב אחרי עדכונים" ----------
export type AppVer = { version: string; date?: string; notes: string[] };
export function appVerOf(v: unknown): AppVer | null {
  const o = (v || {}) as Record<string, unknown>;
  const version = String(o.version || "");
  if (!/^\d{1,3}(\.\d{1,3}){0,3}$/.test(version)) return null;
  const notes = (Array.isArray(o.notes) ? o.notes : []).map((x) => String(x || "").trim().slice(0, 300)).filter(Boolean).slice(0, 8);
  return { version, date: typeof o.date === "string" ? o.date.slice(0, 10) : "", notes };
}
export function appCampaign(a: AppVer): Campaign {
  return {
    subject: `עדכון לאפליקציה לאנדרואיד: גרסה ${a.version}`,
    preheader: a.notes.length ? a.notes.join(" · ").slice(0, 190) : "גרסה חדשה של האפליקציה מוכנה להורדה",
    intro: "ביקשת לקבל עדכון כשיוצאת גרסה חדשה של האפליקציה לאנדרואיד. הגרסה החדשה מוכנה להורדה באתר.",
    items: [{ title: `מה חדש בגרסה ${a.version}`, text: a.notes.map((n) => "• " + n).join("\n"), link: SITE + "/?apk" }],
    outro: "מורידים את הקובץ ומתקינים מעל הגרסה הקיימת. לא צריך למחוק אותה, והרשימות והחשבון נשארים.",
    cta: "להורדת הגרסה החדשה",
  };
}
function appMailFor(cfg: Cfg, c: Campaign, s: { token: string; email: string; name: string; unf: string }) {
  const { html, text } = render(c, s.token, s.name, new Date(), { kind: "app", unf: s.unf });
  return {
    from: `${cfg.from_name} <${cfg.from_email}>`, to: [s.email], reply_to: cfg.reply_to, subject: c.subject, html, text,
    headers: { "List-Unsubscribe": `<${FN_URL}?au=${encodeURIComponent(s.unf)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}
async function appRelease(admin: Admin, cfg: Cfg, key: string, budget: number, notes: string[]) {
  let a: AppVer | null = null;
  try {
    const r = await fetch(SITE + "/download/app-version.json?t=" + Date.now(), { signal: AbortSignal.timeout(10000), headers: { "Cache-Control": "no-cache" } });
    if (r.ok) a = appVerOf(await r.json());
  } catch { /* האתר לא ענה — ננסה בשעה הבאה */ }
  if (!a) { notes.push("app: no version"); return 0; }
  const { data: first } = await admin.rpc("app_follow_pick", { p_ver: a.version, p_limit: 1 });
  if (!first?.length) return 0;
  if (budget <= 0) { notes.push("app: cap reached"); return 0; }
  // שורת מייל אחת לכל גרסה (כדי שבבק אופיס יופיעו פתיחות ולחיצות, והשליחות נספרות במכסה)
  const tag = "app:" + a.version, c = appCampaign(a);
  let { data: camp } = await admin.from("email_campaigns").select("id").eq("note", tag).maybeSingle();
  if (!camp) {
    const now = new Date().toISOString();
    ({ data: camp } = await admin.from("email_campaigns").insert({ ...c, status: "done", note: tag, auto: false, created_by: null, started_at: now, finished_at: now }).select("id").single());
  }
  if (!camp) return 0;
  const cid = camp.id as string;
  let sent = 0, rounds = 0;
  while (budget > 0 && rounds++ < 50) {
    const n = Math.min(budget, 100);
    const { data: who } = await admin.rpc("app_follow_pick", { p_ver: a.version, p_limit: n });
    if (!who?.length) break;
    const list = who as { user_id: string; email: string; name: string; token: string }[];
    // מי שכבר קיבל מייל על הגרסה הזאת (למשל הרצה קודמת שנעצרה באמצע) — רק מסמנים
    const { data: had } = await admin.from("email_sends").select("user_id").eq("campaign_id", cid).eq("test", false).in("user_id", list.map((w) => w.user_id));
    const done = new Set((had || []).map((r: { user_id: string }) => r.user_id));
    if (done.size) await admin.from("app_follows").update({ notified_ver: a.version }).in("user_id", [...done]);
    const fresh = list.filter((w) => !done.has(w.user_id));
    if (!fresh.length) continue;
    const { data: ins, error } = await admin.from("email_sends").insert(fresh.map((w) => ({ campaign_id: cid, user_id: w.user_id, email: w.email, status: "queued" }))).select("id,token,user_id,email");
    if (error) { notes.push("app insert: " + error.message); break; }
    if (!ins?.length) break;
    const by = new Map(list.map((w) => [w.user_id, w]));
    try {
      const res = await resendBatch(key, ins.map((r: { token: string; email: string; user_id: string }) => appMailFor(cfg, c, { token: r.token, email: r.email, name: by.get(r.user_id)?.name || "", unf: by.get(r.user_id)?.token || "" })), "app-" + ins[0].token);
      for (let i = 0; i < ins.length; i++) {
        await admin.from("email_sends").update({ status: res[i]?.id ? "sent" : "failed", provider_id: res[i]?.id || "", sent_at: new Date().toISOString(), error: res[i]?.id ? "" : "no id" }).eq("id", ins[i].id);
        if (res[i]?.id) sent++;
      }
      await admin.from("app_follows").update({ notified_ver: a.version, mailed_at: new Date().toISOString() }).in("user_id", ins.map((r: { user_id: string }) => r.user_id));
    } catch (e) {
      await admin.from("email_sends").delete().in("id", ins.map((r: { id: number }) => r.id));
      notes.push("app: " + String((e as Error).message).slice(0, 120));
      break;
    }
    budget -= ins.length;
    if (list.length < n) break;
  }
  if (sent) notes.push(`app ${a.version}: ${sent} sent`);
  return sent;
}
async function appUnfollow(admin: Admin, tok: string) {
  if (!/^[0-9a-f]{20,64}$/.test(tok)) return false;
  const { data } = await admin.from("app_follows").delete().eq("token", tok).select("user_id");
  return !!data?.length;
}

// טיוטה מ"מה חדש" של השבוע האחרון
export function draftFrom(ups: { title: string; body: string }[]): Campaign {
  const items: Item[] = ups.slice(0, 6).map((u) => ({ title: u.title, text: u.body }));
  return {
    subject: ups.length ? "מה חדש ברשימת קניות: עדכוני השבוע" : "תזכורת שבועית מרשימת קניות",
    preheader: ups.length ? ups.map((u) => u.title).join(" · ").slice(0, 190) : "הרשימה המשפחתית, השוואת המחירים והעוזרת יאמי זמינים עבורך בכל עת",
    intro: ups.length ? "ריכזנו עבורך את העדכונים והשיפורים שנוספו השבוע לאתר ולאפליקציה." : "רצינו להזכיר שהרשימה המשפחתית, השוואת המחירים בין החנויות והעוזרת יאמי זמינים עבורך בכל עת, באתר ובאפליקציה.",
    items, outro: "תודה שבחרת ברשימת קניות. נשמח לשמוע ממך: אפשר להשיב ישירות למייל זה.", cta: "לכניסה לאתר",
  };
}
function nextSendAt(cfg: Cfg, from = new Date()) {
  // היום הבא (או היום, אם עוד לא הגענו לשעה) שבו יום השבוע = send_day, בשעה hour בשעון ישראל
  for (let i = 0; i < 8; i++) {
    const d = new Date(from.getTime() + i * 864e5);
    const p = ilParts(d);
    if (p.day !== cfg.send_day) continue;
    const off = ilOffset(d);
    // מוצאי שבת: 75 דקות אחרי השקיעה (הריצה של כל שעה תתחיל לשלוח מיד אחר כך)
    const at = p.day === 6 ? new Date(sunset(p.ymd).getTime() + (AFTER_MIN + 3) * 6e4)
      : new Date(Date.parse(`${p.ymd}T${String(cfg.hour).padStart(2, "0")}:${String(cfg.minute || 0).padStart(2, "0")}:00Z`) - off * 60000);
    if (at.getTime() > from.getTime()) return at;
  }
  return new Date(from.getTime() + 3 * 864e5);
}
function ilOffset(d: Date) { // דקות: שעון ישראל פחות UTC
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", timeZoneName: "longOffset" }).formatToParts(d).map((x) => [x.type, x.value]));
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(p.timeZoneName || "");
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 120;
}

// ---------- 💌 תשובה לפנייה מהבק אופיס ----------
// מנהל כותב תשובה מתחת להערה או לפנייה מאתר יסוד שביסוד, והיא נשלחת במייל לפונה, עם ההודעה שלו מצוטטת למטה,
// כדי שיהיה ברור על מה עונים. זו תשובה חד-פעמית למי שפנה בעצמו, ולכן אין בה "פרסומת" או קישור הסרה.
// אסור להכניס לתשובה תוכן שיווקי (חוק התקשורת, סעיף 30א). התשובה נשמרת ב-feedback_replies.
const YESOD_PREFIX = "🌐 פנייה מאתר יסוד שביסוד";
export function replyParts(message: string) {
  const lines = String(message || "").split(/\r?\n/);
  const yesod = lines[0]?.startsWith(YESOD_PREFIX) || false;
  let body = yesod ? lines.slice(1) : lines;
  // "(אישר/ה את הודעת הפרטיות ...)" בסוף פנייה מהאתר — זה לא חלק מהשאלה
  if (yesod && /^\(אישר\/ה את הודעת הפרטיות/.test(body[body.length - 1] || "")) body = body.slice(0, -1);
  return { yesod, original: body.join("\n").trim() };
}
export function replyMail(cfg: Cfg, f: { name: string; email: string; message: string; created_at: string }, text: string) {
  const { yesod, original } = replyParts(f.message);
  const brand = yesod ? "יסוד שביסוד" : cfg.from_name;
  const subject = yesod ? "תשובה לפנייה שלך באתר יסוד שביסוד" : "תשובה להערה שלך ברשימת קניות";
  const d = new Date(f.created_at);
  const when = d.toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", year: "numeric" }) + " בשעה " +
    d.toLocaleTimeString("he-IL", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit" });
  const hi = f.name ? `שלום ${f.name},` : "שלום,";
  const foot = `קיבלת את המייל הזה כי פנית אלינו ב-${when}. זו תשובה לפנייה שלך בלבד, ולא יישלחו אליך מיילים נוספים בלי בקשה ממך. אפשר להשיב למייל הזה ישירות.`;
  // עיצוב לפי המותג: יסוד שביסוד = כחול כהה וזהב עם הלוגו; רשימת קניות = ירוק עם הלוגו של האתר. טבלאות, כי כך זה נראה טוב בכל תוכנות המייל
  const B = yesod
    ? { bar: "#13203a", accent: "#c9a227", head: `<img src="${YESOD_LOGO}" width="196" height="64" alt="יסוד שביסוד" style="display:block;border:0;width:196px;max-width:100%;height:auto">`, url: "https://yesod.yamshopping.com/", host: "yesod.yamshopping.com" }
    : { bar: "#0f5d50", accent: "#0f5d50", head: `<img src="${LOGO}" width="44" height="44" alt="" style="display:inline-block;border:0;border-radius:10px;vertical-align:middle"> <span style="color:#fff;font-size:20px;font-weight:bold;vertical-align:middle">${esc(brand)}</span>`, url: SITE + "/", host: "www.yamshopping.com" };
  const html = `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef0f3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef0f3"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;direction:rtl;text-align:right">
<tr><td style="background:${B.bar};padding:22px 28px;text-align:right" dir="rtl"><a href="${B.url}" style="text-decoration:none">${B.head}</a></td></tr>
<tr><td style="height:4px;line-height:4px;font-size:0;background:${B.accent}">&nbsp;</td></tr>
<tr><td style="padding:28px 28px 8px;color:#1f2733;font-size:16px;line-height:1.75" dir="rtl">
<p style="margin:0 0 14px;font-size:17px;font-weight:bold;color:${B.bar}">${esc(hi)}</p>
<div style="margin:0">${para(text)}</div>
<p style="margin:22px 0 0">בברכה,<br><b style="color:${B.bar}">${esc(brand)}</b></p>
</td></tr>
<tr><td style="padding:18px 28px 26px" dir="rtl">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#f6f7f9;border-right:4px solid ${B.accent};border-radius:8px;padding:14px 16px;color:#5b6370;font-size:14px;line-height:1.65;text-align:right" dir="rtl">
<div style="margin:0 0 6px;font-size:12px;color:#8a93a0;font-weight:bold">ההודעה שלך מ-${esc(when)}:</div>${esc(original).replace(/\r?\n/g, "<br>")}</td></tr></table>
</td></tr>
<tr><td style="background:#f6f7f9;border-top:1px solid #e3e6ea;padding:16px 28px;color:#8a93a0;font-size:12px;line-height:1.6;text-align:right" dir="rtl">${esc(foot)}<br><a href="${B.url}" style="color:${B.accent};text-decoration:none;font-weight:bold" dir="ltr">${B.host}</a></td></tr>
</table></td></tr></table></body></html>`;
  const quoted = original.split(/\r?\n/).map((l) => "> " + l).join("\n");
  const txt = `${hi}\n\n${plain(text)}\n\nבברכה,\n${brand}\n\nההודעה שלך מ-${when}:\n${quoted}\n\n${foot}\n${B.url}`;
  return { from: `${brand} <${cfg.from_email}>`, to: [f.email], reply_to: cfg.reply_to, subject, html, text: txt };
}
async function sendReply(admin: Admin, cfg: Cfg, key: string, me: { id: string }, r: { id?: unknown; text?: unknown }): Promise<[unknown, number]> {
  if (!key) return [{ error: "no_key" }, 400];
  const id = String(r?.id || ""), text = String(r?.text || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return [{ error: "not_found" }, 404];
  if (text.length < 2 || text.length > 5000) return [{ error: "bad_text" }, 400];
  const { data: f } = await admin.from("feedback").select("id,name,email,message,created_at").eq("id", id).maybeSingle();
  if (!f) return [{ error: "not_found" }, 404];
  const to = String(f.email || "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(to)) return [{ error: "no_email" }, 400];
  const { count } = await admin.from("feedback_replies").select("id", { count: "exact", head: true }).gt("sent_at", new Date(Date.now() - 3600e3).toISOString());
  if ((count || 0) >= 30) return [{ error: "rate" }, 429];
  const { data: row, error } = await admin.from("feedback_replies").insert({ feedback_id: f.id, body: text, sent_by: me.id }).select("id").single();
  if (error) return [{ error: error.message }, 500];
  try {
    const [res] = await resendBatch(key, [replyMail(cfg, { ...f, email: to }, text)], "reply-" + row.id);
    await admin.from("feedback_replies").update({ provider_id: res?.id || "" }).eq("id", row.id);
    await admin.from("feedback").update({ is_read: true }).eq("id", f.id);
    return [{ ok: true, to }, 200];
  } catch (e) {
    await admin.from("feedback_replies").delete().eq("id", row.id);
    return [{ error: String((e as Error).message) }, 502];
  }
}

// ---------- ✉️ מייל היכרות — לכתובת אחת, מהבק אופיס ----------
// חוק התקשורת (סעיף 30א): רק למי שביקש או הסכים לקבל (המנהל מסמן איך), "פרסומת" בתחילת הנושא, הסרה בלחיצה,
// ופרטי השולח. כתובת שביקשה הסרה (email_block) או משתמש שכיבה את המייל השבועי — לא מקבלים. כל כתובת מקבלת את המייל הזה פעם אחת.
export const INTRO_SUBJECT = "הכירו את רשימת קניות: הקניות של הבית, פשוט וחסכוני";
// biz = פנייה חד־פעמית לעסק שמבקשת את הסכמתו (סעיף 30א(ג)) — לא לאדם פרטי. בלחיצה על "כן" הסכמתו נרשמת (consent = biz_yes)
export const INTRO_CONSENT: Record<string, string> = { asked: "ביקש/ה לקבל מידע", agreed: "הסכים/ה לקבל מייל", biz: "עסק: פנייה חד־פעמית לבקשת הסכמה" };
export type IntroOpts = { name?: string; note?: string; from_name?: string; biz?: boolean };
const INTRO_FEATS: [string, string, string][] = [
  ["🛒", "רשימה אחת לכל הבית", "כל בני המשפחה מוסיפים ומסמנים מהטלפון או מהמחשב, והרשימה מתעדכנת אצל כולם מיד."],
  ["🔎", "השוואת מחירים אמיתית", "מחירים מעודכנים מרשתות השיווק לפי חוק שקיפות המחירים, כולל המבצעים בסניפים שבחרתם."],
  ["🧺", "איפה כל הרשימה הכי זולה", "בלחיצה אחת רואים באיזו חנות הסל שלכם יוצא הכי זול, וכל שבוע גם הסל הזול בעיר."],
  ["💬", "ימי, העוזר האישי", "כותבים או אומרים \"חלב, ביצים ולחם\" וימי מוסיף לרשימה, מציע ועונה על שאלות."],
  ["🧾", "קבלות ותקציב הבית", "מצלמים קבלה או מעלים קישור, ורואים כמה הוצאתם החודש ועל מה."],
  ["📱", "אפליקציה לאנדרואיד", "וידג'ט במסך הבית והתראות על מבצעים, וגם גרסה בלי אינטרנט בכלל לטלפון כשר."],
];
const INTRO_STEPS = ["נכנסים ל-yamshopping.com (בלי התקנה)", "בוחרים את הסניפים הקרובים אליכם", "כותבים רשימה ורואים איפה הכי משתלם"];
export function introRender(token: string, o: IntroOpts = {}, when = new Date()) {
  const t = encodeURIComponent(token);
  const go = (g: string) => `${FN_URL}?c=${t}&g=${g}`;
  const main = `${FN_URL}?c=${t}&n=0`;
  const unsub = `${SITE}/mail.html?t=${t}&a=unsub`;
  const sender = (o.from_name || "").trim() || "צוות רשימת קניות";
  const name = (o.name || "").trim().slice(0, 40), note = (o.note || "").trim().slice(0, 600);
  const NAVY = "#1e3a5f", INK = "#1d2939", MUTED = "#667085", LINE = "#e4e7ec", GREEN = "#1b7d65";
  const txt = `font-family:${FONT};font-size:15px;line-height:1.75;color:${INK}`;
  const cell = (f: [string, string, string]) => `<td width="50%" valign="top" class="col" style="width:50%;padding:0 6px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="background:#ffffff;border:1px solid ${LINE};border-radius:12px"><tr><td style="padding:16px 16px 14px;text-align:right">
<div style="font-size:26px;line-height:32px;padding:0 0 6px">${f[0]}</div>
<div style="font-family:${FONT};font-size:15.5px;line-height:1.4;font-weight:700;color:#101828;padding:0 0 4px">${f[1]}</div>
<div style="font-family:${FONT};font-size:13.5px;line-height:1.6;color:#475467">${esc(f[2])}</div>
</td></tr></table></td>`;
  const grid: string[] = [];
  for (let k = 0; k < INTRO_FEATS.length; k += 2) grid.push(`<tr>${cell(INTRO_FEATS[k])}${cell(INTRO_FEATS[k + 1])}</tr>`);
  const steps = INTRO_STEPS.map((s, i) => `<tr><td width="38" valign="top" style="width:38px;padding:0 0 10px 10px"><div style="width:28px;height:28px;line-height:28px;border-radius:14px;background:${GREEN};color:#ffffff;font-family:${FONT};font-size:14px;font-weight:700;text-align:center">${i + 1}</div></td><td valign="middle" style="padding:0 0 10px;font-family:${FONT};font-size:15px;line-height:1.5;color:${INK};text-align:right">${esc(s)}</td></tr>`).join("");
  const agree = `${SITE}/mail.html?t=${t}&a=agree`;
  // לעסק (פנייה חד־פעמית): בלי שורת הסבר — רק כרטיס "כן, אשמח לקבל עדכונים", קישור ההסרה ופרטי השולח
  const why = o.biz ? ""
    : "קיבלת את המייל הזה מפני שביקשת או הסכמת לקבל מאיתנו מידע על רשימת קניות. זה מייל חד־פעמי: לא צירפנו אותך לשום רשימת תפוצה.";
  const ask = o.biz ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="margin:0 0 20px;background:#eaf5f0;border:1px solid #cfe8dc;border-radius:12px"><tr><td style="padding:18px 20px;text-align:right">
<div style="font-family:${FONT};font-size:16px;line-height:1.45;font-weight:700;color:#101828;padding:0 0 4px">רוצים לשמוע מאיתנו מדי פעם?</div>
<div style="font-family:${FONT};font-size:14px;line-height:1.65;color:#344054;padding:0 0 12px">עדכונים קצרים על חידושים באתר ועל אפשרויות לעסקים.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr><td style="background:${GREEN};border-radius:8px;mso-padding-alt:10px 20px"><a href="${agree}" style="display:inline-block;padding:10px 20px;font-family:${FONT};font-size:14px;font-weight:700;color:#ffffff;text-decoration:none">כן, אשמח לקבל עדכונים</a></td></tr></table>
</td></tr></table>` : "";
  const html = `<!doctype html>
<html lang="he" dir="rtl" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(INTRO_SUBJECT)}</title>
<style>
body{margin:0!important;padding:0!important;width:100%!important;background:#eef2f6}
a{color:${NAVY}}
@media only screen and (max-width:620px){.wrap{width:100%!important}.px{padding-left:16px!important;padding-right:16px!important}.h1{font-size:23px!important}.col{display:block!important;width:100%!important;padding:0 0 12px!important}.btn a{display:block!important}}
</style>
</head>
<body style="margin:0;padding:0;background:#eef2f6;direction:rtl">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">רשימה משותפת לכל הבית, מחירים מכל הרשתות, והסל הכי זול לרשימה שלכם. חינם.${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef2f6" dir="rtl"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="width:600px;max-width:600px">
<tr><td class="px" style="background:${NAVY};border-radius:14px 14px 0 0;padding:20px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr>
<td style="text-align:right;vertical-align:middle"><a href="${main}" style="text-decoration:none"><img src="${LOGO}" width="40" height="40" alt="רשימת קניות" style="display:inline-block;vertical-align:middle;border:2px solid #ffffff;border-radius:50%;background:#ffffff"><span style="font-family:${FONT};font-size:19px;font-weight:700;color:#ffffff;vertical-align:middle;padding-right:10px">רשימת קניות</span></a></td>
<td style="text-align:left;vertical-align:middle;font-family:${FONT};font-size:12px;font-weight:700;color:#c7d4e4;white-space:nowrap">נעים להכיר</td>
</tr></table></td></tr>
<tr><td class="px" style="background:#ffffff;padding:30px 28px 24px;text-align:right">
<div style="font-family:${FONT};font-size:12.5px;color:${MUTED};padding:0 0 10px">${esc(dateLine(when))}</div>
<div class="h1" style="font-family:${FONT};font-size:27px;line-height:1.3;font-weight:800;color:#101828;padding:0 0 14px">הקניות של הבית,<br><span style="color:${GREEN}">פשוט וחסכוני יותר.</span></div>
<div style="${txt};padding:0 0 4px">${name ? `שלום ${esc(name)},` : "שלום רב,"}</div>
<div style="${txt}"><strong>רשימת קניות</strong> היא אתר ואפליקציה לניהול הקניות של הבית: רשימה אחת שכל המשפחה רואה, ומחירים אמיתיים מכל רשתות השיווק, כדי לדעת לפני היציאה מהבית איפה הכי משתלם לקנות. השימוש חינם.</div>
${note ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="margin:18px 0 0"><tr><td style="background:#f6f8fb;border-right:4px solid ${NAVY};border-radius:8px;padding:14px 16px;text-align:right">
<div style="font-family:${FONT};font-size:12px;font-weight:700;color:${MUTED};padding:0 0 4px">הודעה אישית מ${esc(sender)}</div>
<div style="font-family:${FONT};font-size:14.5px;line-height:1.7;color:${INK}">${esc(note).replace(/\r?\n/g, "<br>")}</div></td></tr></table>` : ""}
</td></tr>
<tr><td class="px" style="background:#f6f8fb;border-top:1px solid ${LINE};padding:22px 22px 8px">
<div style="font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:.3px;color:${MUTED};padding:0 6px 12px;text-align:right">מה מקבלים</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl">${grid.join("")}</table>
</td></tr>
<tr><td class="px" style="background:#ffffff;border-top:1px solid ${LINE};padding:24px 28px 8px;text-align:right">
<div style="font-family:${FONT};font-size:17px;line-height:1.45;font-weight:700;color:#101828;padding:0 0 14px">מתחילים בשלושה צעדים</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl">${steps}</table>
</td></tr>
<tr><td class="px" style="background:#ffffff;padding:6px 28px 26px;text-align:right">
${ask}<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr><td align="center" style="background:${NAVY};border-radius:10px;mso-padding-alt:14px 32px"><a href="${main}" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;text-align:center">לפתיחת רשימה ראשונה</a></td></tr></table>
<div style="font-family:${FONT};font-size:14px;line-height:1.7;color:#344054;padding:16px 0 0">יש לכם שאלה? פשוט משיבים למייל הזה, ונשמח לעזור.</div>
<div style="${txt};padding:18px 0 0">בברכה,<br><strong style="color:#101828">${esc(sender)}</strong><br><span style="font-size:13px;color:${MUTED}">רשימת קניות · www.yamshopping.com</span></div>
</td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 14px 14px;font-size:0;line-height:0;height:6px">&nbsp;</td></tr>
<tr><td class="px" style="padding:6px 28px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl"><tr>
${["prices", "sal", "apk"].map((g) => `<td width="33%" align="center" valign="top" style="width:33%;padding:8px 4px 0"><a href="${go(g)}" style="display:block;background:#ffffff;border:1px solid ${LINE};border-radius:10px;padding:12px 4px;font-family:${FONT};font-size:13px;font-weight:700;color:${NAVY};text-decoration:none"><span style="font-size:20px;line-height:28px">${QUICK[g].icon}</span><br>${QUICK[g].label}</a></td>`).join("")}
</tr></table></td></tr>
<tr><td class="px" style="padding:16px 28px 8px;text-align:center;font-family:${FONT};font-size:12px;line-height:1.8;color:#7a8594">
${why ? why + "<br>\n" : ""}<a href="${unsub}" style="color:#475467;font-weight:700;text-decoration:underline">לא לקבל מאיתנו מיילים בכלל</a> &nbsp;·&nbsp; <a href="${SITE}/privacy.html" style="color:#7a8594;text-decoration:underline">מדיניות פרטיות</a><br>
השולח: רשימת קניות${POSTAL ? ` · ${esc(POSTAL)}` : ""} · info@yamshopping.com · www.yamshopping.com<br>
© ${when.getFullYear()} YAMSHOPPING · כל הזכויות שמורות
</td></tr>
</table></td></tr></table>
<img src="${FN_URL}?o=${t}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;opacity:0">
</body></html>`;
  const text = [dateLine(when), "", name ? `שלום ${name},` : "שלום רב,",
    "רשימת קניות היא אתר ואפליקציה לניהול הקניות של הבית: רשימה אחת שכל המשפחה רואה, ומחירים אמיתיים מכל רשתות השיווק, כדי לדעת לפני היציאה מהבית איפה הכי משתלם לקנות. השימוש חינם.",
    note ? `הודעה אישית מ${sender}:\n${note}` : undefined,
    "מה מקבלים:\n" + INTRO_FEATS.map((f) => `${f[0]} ${f[1]}: ${f[2]}`).join("\n"),
    "מתחילים בשלושה צעדים:\n" + INTRO_STEPS.map((s, i) => `${i + 1}. ${s}`).join("\n"),
    o.biz ? `רוצים לשמוע מאיתנו מדי פעם? כן, אשמח לקבל עדכונים: ${agree}` : undefined,
    `לפתיחת רשימה ראשונה: ${SITE}/?src=mail`, "יש לכם שאלה? פשוט משיבים למייל הזה.", `בברכה,\n${sender}\nרשימת קניות · www.yamshopping.com`,
    why || undefined, `השולח: רשימת קניות${POSTAL ? ` · ${POSTAL}` : ""} · info@yamshopping.com`, `לא לקבל מאיתנו מיילים בכלל: ${unsub}`,
  ].filter((x) => x !== undefined).join("\n\n");
  return { html, text };
}
// השולח: רק כתובת בדומיין שלנו (רק הוא מאומת ב-Resend — כתובת מדומיין אחר, כמו ג'ימייל, תיחסם או תגיע לספאם)
export function introSender(cfg: Cfg, r: { from_email?: unknown; from_name?: unknown; reply_to?: unknown }) {
  const from = String(r.from_email || "").trim().toLowerCase();
  const from_email = /^[a-z0-9._-]{1,40}@yamshopping\.com$/.test(from) ? from : cfg.reply_to;
  const from_name = String(r.from_name || "").replace(/[<>"\r\n]/g, "").trim().slice(0, 60) || cfg.from_name;
  const rt = String(r.reply_to || "").trim().toLowerCase();
  const reply_to = /^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(rt) ? rt : from_email;
  return { from_email, from_name, reply_to };
}
async function introCampaign(admin: Admin) {
  const { data } = await admin.from("email_campaigns").select("id").eq("note", "intro").order("created_at").limit(1);
  if (data?.length) return data[0].id as string;
  const now = new Date().toISOString();
  const { data: c, error } = await admin.from("email_campaigns").insert({ subject: INTRO_SUBJECT, intro: "מייל היכרות — נשלח לכתובת אחת בכל פעם מהבק אופיס", status: "done", note: "intro", created_by: null, started_at: now, finished_at: now }).select("id").single();
  if (error) throw new Error(error.message);
  return c.id as string;
}
async function sendIntro(admin: Admin, cfg: Cfg, key: string, me: { id: string; email?: string }, r: Record<string, unknown>): Promise<[unknown, number]> {
  if (!key) return [{ error: "no_key" }, 400];
  const test = r.test === true;
  const to = String(test ? me.email || "" : r.to || "").trim().toLowerCase();
  if (!/^[^\s@<>"]{1,64}@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(to) || to.length > 254) return [{ error: "bad_email" }, 400];
  const consent = String(r.consent || "");
  if (!test && !INTRO_CONSENT[consent]) return [{ error: "consent" }, 400];
  const s = introSender(cfg, r);
  const camp = await introCampaign(admin);
  // מכסה: עד 20 בשעה, ולא על חשבון מיילי ההרשמה והאימות (100 ביום ב-Resend החינמי)
  const { count: hour } = await admin.from("email_sends").select("id", { count: "exact", head: true }).eq("campaign_id", camp).gt("sent_at", new Date(Date.now() - 3600e3).toISOString());
  if ((hour || 0) >= 20) return [{ error: "rate" }, 429];
  const counts = ((await admin.rpc("email_counts")).data || {}) as { today?: number };
  if ((counts.today || 0) >= 90) return [{ error: "cap" }, 429];
  let uid: string | null = null;
  if (!test) {
    const { data: blk, error: be } = await admin.from("email_block").select("at").eq("email", to).maybeSingle();
    if (be) return [{ error: "sql" }, 500];
    if (blk) return [{ error: "blocked", at: blk.at }, 409];
    const { data: who } = await admin.rpc("email_intro_who", { p_email: to });
    if (who?.off) return [{ error: "blocked" }, 409];
    uid = who?.uid || null;
    const { data: was } = await admin.from("email_sends").select("sent_at").eq("campaign_id", camp).eq("email", to).eq("test", false).neq("status", "failed").limit(1);
    if (was?.length) return [{ error: "already", at: was[0].sent_at }, 409];
  }
  const { data: row, error } = await admin.from("email_sends").insert({ campaign_id: camp, user_id: test ? me.id : uid, email: to, test, status: "queued", sent_by: me.id, consent: test ? "" : consent }).select("id,token").single();
  if (error) return [{ error: /column|relation/.test(error.message) ? "sql" : error.message }, 500];
  const { data: pr } = test ? await admin.from("profiles").select("name").eq("id", me.id).maybeSingle() : { data: null };
  const { html, text } = introRender(row.token, { name: test ? String(pr?.name || "") : String(r.name || ""), note: String(r.note || ""), from_name: s.from_name, biz: consent === "biz" });
  try {
    const [res] = await resendBatch(key, [{
      from: `${s.from_name} <${s.from_email}>`, to: [to], reply_to: s.reply_to, subject: (test ? "[ניסיון] " : "") + adSubject(INTRO_SUBJECT), html, text,
      headers: { "List-Unsubscribe": `<${FN_URL}?lu=${encodeURIComponent(row.token)}>, <mailto:${cfg.reply_to}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }], "intro-" + row.token);
    await admin.from("email_sends").update({ status: "sent", provider_id: res?.id || "", sent_at: new Date().toISOString() }).eq("id", row.id);
    return [{ ok: true, to, from: s.from_email }, 200];
  } catch (e) {
    await admin.from("email_sends").update({ status: "failed", error: String((e as Error).message).slice(0, 300) }).eq("id", row.id);
    return [{ error: String((e as Error).message) }, 502];
  }
}

// ---------- אימות ----------
function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}
async function mfaOk(admin: Admin, user: { id?: string; factors?: { status?: string }[] } | null | undefined, token: string) {
  let jwt: { aal?: string; session_id?: string } = {};
  try { jwt = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { /* */ }
  if (jwt.aal === "aal2") return true;
  // 🔑 קוד אישי / קוד גיבוי (PR 119): החיבור שאומת נרשם ב-mfa_alt_sessions — כמו public.mfa_ok() במסד
  const uid = user?.id || "";
  const [s, a, b] = await Promise.all([
    jwt.session_id ? admin.from("mfa_alt_sessions").select("session_id").eq("session_id", jwt.session_id).eq("user_id", uid).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("mfa_alt").select("pin_hash").eq("user_id", uid).maybeSingle(),
    admin.from("mfa_backup").select("user_id").eq("user_id", uid).is("used_at", null).limit(1),
  ]);
  if (s.data) return true;
  const hasTotp = (user?.factors || []).some((f) => f.status === "verified");
  const hasAlt = !!(a.data as { pin_hash?: string | null } | null)?.pin_hash || ((b.data as unknown[] | null) || []).length > 0;
  if (!hasTotp && !hasAlt) return true;
  // הבעלים כיבה את האימות הדו-שלבי לכל האתר (בבק אופיס)
  const { data } = await admin.from("mfa_settings").select("off").eq("id", 1).maybeSingle();
  return data?.off === true;
}
async function adminUser(admin: Admin, token: string) {
  if (!token) return null;
  const { data: u } = await admin.auth.getUser(token);
  const usr = u?.user;
  if (!usr) return null;
  let ok = isOwnerUser(usr);
  if (!ok) { const { data: st } = await admin.from("staff").select("role").eq("user_id", usr.id).maybeSingle(); ok = st?.role === "admin"; }
  if (ok && !(await mfaOk(admin, usr, token))) ok = false;
  return ok ? usr : null;
}
// חתימת Webhook של Resend (Svix)
export async function svixOk(secret: string, id: string, ts: string, sig: string, body: string) {
  if (!secret || !id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const raw = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  const k = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`${id}.${ts}.${body}`)));
  const want = btoa(String.fromCharCode(...mac));
  return sig.split(" ").some((s) => { const [v, b] = s.split(","); return v === "v1" && sameSecret(b || "", want); });
}

// ---------- פעולות לפי קישור מהמייל ----------
async function bySend(admin: Admin, token: string) {
  if (!/^[0-9a-f]{20,64}$/.test(token)) return null;
  const { data } = await admin.from("email_sends").select("id,campaign_id,user_id,email,test,opened_at,clicked_at,liked_at,unsub_at,opens,clicks").eq("token", token).maybeSingle();
  return data;
}
async function unsubscribe(admin: Admin, s: { id: number; user_id: string | null; email?: string; test: boolean; unsub_at: string | null }, how: string, reason = "") {
  if (s.test) return;
  const now = new Date().toISOString();
  if (!s.unsub_at) await admin.from("email_sends").update({ unsub_at: now }).eq("id", s.id);
  // הכתובת עצמה נחסמת גם למייל ההיכרות (וגם כשאין לה חשבון באתר)
  if (s.email) await admin.from("email_block").upsert({ email: String(s.email).toLowerCase(), at: now, how }, { onConflict: "email" });
  if (!s.user_id) return;
  await admin.from("email_subs").upsert({ user_id: s.user_id, weekly: false, unsub_at: now, unsub_how: how, unsub_reason: reason.slice(0, 300), updated_at: now }, { onConflict: "user_id" });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const admin = createClient(SB_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const url = new URL(req.url);
  try {
    // 1) פתיחה (תמונה שקופה)
    if (req.method === "GET" && url.searchParams.has("o")) {
      const s = await bySend(admin, url.searchParams.get("o") || "");
      if (s && !s.test) await admin.from("email_sends").update({ opened_at: s.opened_at || new Date().toISOString(), opens: (s.opens || 0) + 1 }).eq("id", s.id);
      return new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, max-age=0" } });
    }
    // 2) לחיצה על קישור במייל — רק לאתר שלנו (לא מעבירים לכתובת שרירותית)
    if (req.method === "GET" && url.searchParams.has("c")) {
      const s = await bySend(admin, url.searchParams.get("c") || "");
      let to = SITE + "/?src=mail";
      if (s) {
        const { data: c } = await admin.from("email_campaigns").select("items").eq("id", s.campaign_id).maybeSingle();
        const g = quickLink(url.searchParams.get("g") || "");
        to = g || linkFor({ subject: "", items: c?.items || [] }, num(url.searchParams.get("n"), 0, 0, 8));
        if (!s.test) await admin.from("email_sends").update({ clicked_at: s.clicked_at || new Date().toISOString(), clicks: (s.clicks || 0) + 1, opened_at: s.opened_at || new Date().toISOString() }).eq("id", s.id);
      }
      return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });
    }
    // 3) הסרה בלחיצה אחת מתוך תוכנת המייל (List-Unsubscribe-Post)
    if (req.method === "POST" && url.searchParams.has("lu")) {
      const s = await bySend(admin, url.searchParams.get("lu") || "");
      if (s) await unsubscribe(admin, s, "one-click");
      return new Response("ok", { headers: { "Content-Type": "text/plain" } });
    }
    // 3ב) הפסקת מעקב אחרי עדכוני האפליקציה בלחיצה אחת מתוך תוכנת המייל
    if (req.method === "POST" && url.searchParams.has("au")) {
      await appUnfollow(admin, url.searchParams.get("au") || "");
      return new Response("ok", { headers: { "Content-Type": "text/plain" } });
    }
    // 4) Webhook מ-Resend: נמסר / חזר / דווח כספאם / נפתח / לחצו
    if (req.method === "POST" && url.searchParams.get("hook") === "resend") {
      const body = await req.text();
      const secret = Deno.env.get("RESEND_WEBHOOK_SECRET") || "";
      if (!(await svixOk(secret, req.headers.get("svix-id") || "", req.headers.get("svix-timestamp") || "", req.headers.get("svix-signature") || "", body))) return json({ error: "bad signature" }, 401);
      const ev = JSON.parse(body || "{}");
      const pid = String(ev?.data?.email_id || "");
      if (!pid) return json({ ok: true });
      const { data: s } = await admin.from("email_sends").select("id,user_id,email,test,opened_at,clicked_at,delivered_at").eq("provider_id", pid).maybeSingle();
      if (!s) return json({ ok: true });
      const now = new Date().toISOString();
      const type = String(ev.type || "");
      if (type === "email.delivered") await admin.from("email_sends").update({ delivered_at: s.delivered_at || now }).eq("id", s.id);
      else if (type === "email.opened") await admin.from("email_sends").update({ opened_at: s.opened_at || now }).eq("id", s.id);
      else if (type === "email.clicked") await admin.from("email_sends").update({ clicked_at: s.clicked_at || now }).eq("id", s.id);
      else if (type === "email.bounced" && String(ev?.data?.bounce?.type || "Permanent") !== "Transient") {
        await admin.from("email_sends").update({ bounced_at: now, status: "bounced" }).eq("id", s.id);
        if (s.user_id && !s.test) await admin.from("email_subs").upsert({ user_id: s.user_id, status: "bounced", updated_at: now }, { onConflict: "user_id" });
      } else if (type === "email.complained") {
        await admin.from("email_sends").update({ complained_at: now, status: "complained" }).eq("id", s.id);
        if (!s.test && s.email) await admin.from("email_block").upsert({ email: String(s.email).toLowerCase(), at: now, how: "spam" }, { onConflict: "email" });
        if (s.user_id && !s.test) await admin.from("email_subs").upsert({ user_id: s.user_id, status: "complained", weekly: false, unsub_at: now, unsub_how: "spam", updated_at: now }, { onConflict: "user_id" });
      }
      return json({ ok: true });
    }
    if (req.method !== "POST") return json({ error: "method" }, 405);
    const b = await req.json().catch(() => ({}));

    // 5א) מהאתר: yamshopping.com/?appunf=... (הקישור במייל על גרסה חדשה) — הפסקת המעקב
    if (typeof b.appunf === "string") return json({ ok: await appUnfollow(admin, b.appunf) });

    // 5) מהדף yamshopping.com/mail.html: הסרה / חזרה / אהבתי
    if (typeof b.t === "string" && typeof b.act === "string") {
      if (b.t === "preview") return json({ ok: true, preview: true });
      const s = await bySend(admin, b.t);
      if (!s) return json({ error: "not_found" }, 404);
      const masked = String(s.email).replace(/^(.)(.*)(.@.*)$/, (_m, a, mid, z) => a + "*".repeat(Math.min(6, mid.length)) + z);
      const { data: sub } = s.user_id ? await admin.from("email_subs").select("weekly,status").eq("user_id", s.user_id).maybeSingle() : { data: null };
      const { data: camp } = await admin.from("email_campaigns").select("note").eq("id", s.campaign_id).maybeSingle();
      const intro = camp?.note === "intro";
      const { data: blk } = s.user_id ? { data: null } : await admin.from("email_block").select("email").eq("email", String(s.email).toLowerCase()).maybeSingle();
      const on = s.user_id ? !sub || (sub.weekly && sub.status === "ok") : !blk;
      if (b.act === "info") return json({ ok: true, email: masked, weekly: on, test: s.test, intro });
      if (b.act === "unsub") { await unsubscribe(admin, s, "link", String(b.reason || "")); return json({ ok: true, email: masked, weekly: false, test: s.test, intro }); }
      if (b.act === "resub") {
        if (!s.test) await admin.from("email_block").delete().eq("email", String(s.email).toLowerCase());
        if (!s.test && !s.user_id) { await admin.from("email_sends").update({ unsub_at: null }).eq("id", s.id); return json({ ok: true, email: masked, weekly: true, test: s.test, intro }); }
        if (!s.test && s.user_id) {
          const now = new Date().toISOString();
          await admin.from("email_subs").upsert({ user_id: s.user_id, weekly: true, status: "ok", unsub_at: null, unsub_how: "", unsub_reason: "", updated_at: now, consent_at: now, consent_how: "mail" }, { onConflict: "user_id" });
          await admin.from("email_sends").update({ unsub_at: null }).eq("id", s.id);
        }
        return json({ ok: true, email: masked, weekly: true, test: s.test });
      }
      // עסק שקיבל פנייה חד־פעמית ולחץ "כן, אשמח לקבל עדכונים"
      if (b.act === "agree") {
        if (!intro) return json({ error: "act" }, 400);
        if (!s.test) await admin.from("email_sends").update({ consent: "biz_yes", clicked_at: s.clicked_at || new Date().toISOString(), opened_at: s.opened_at || new Date().toISOString() }).eq("id", s.id).eq("consent", "biz");
        return json({ ok: true, agreed: true, test: s.test });
      }
      if (b.act === "like") {
        if (!s.test && !s.liked_at) await admin.from("email_sends").update({ liked_at: new Date().toISOString(), opened_at: s.opened_at || new Date().toISOString() }).eq("id", s.id);
        return json({ ok: true, liked: true, test: s.test });
      }
      return json({ error: "act" }, 400);
    }

    const { data: cfgRow } = await admin.from("site_config").select("value").eq("key", "email").maybeSingle();
    const cfg = cfgOf(cfgRow?.value);
    const KEY = Deno.env.get("RESEND_API_KEY") || "";
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");

    // 6) הריצה המתוזמנת (מסד הנתונים, עם המפתח הסודי) — או מנהל שלוחץ "להריץ עכשיו"
    let isCron = false;
    const cronSent = (req.headers.get("x-cron-key") || "").trim();
    if (cronSent) {
      const { data: sec } = await admin.from("auth_secret").select("cron_key").eq("id", 1).maybeSingle();
      isCron = sameSecret(cronSent, String(sec?.cron_key || ""));
    }
    const me = isCron ? null : await adminUser(admin, token);
    if (!isCron && !me) return json({ error: "unauthorized" }, 401);

    // --- פעולות מנהל ---
    if (me && b.status) {
      return json({ ok: true, key: !!KEY, webhook: !!Deno.env.get("RESEND_WEBHOOK_SECRET"), window: sendWindow(cfg), next_run: nextRun(cfg)?.toISOString() || null,
        next_run_tomorrow: (() => { const n = new Date(); const y = nextYmd(ilParts(n).ymd); const mid = new Date(Date.parse(y + "T00:00:00Z") - ilOffset(new Date(Date.parse(y + "T12:00:00Z"))) * 6e4); return nextRun(cfg, mid)?.toISOString() || null; })(), cfg, counts: (await admin.rpc("email_counts")).data || {} });
    }
    if (me && b.preview) {
      const c = typeof b.preview === "object" ? b.preview as Campaign : (await admin.from("email_campaigns").select("*").eq("id", String(b.preview)).maybeSingle()).data;
      if (!c) return json({ error: "not_found" }, 404);
      const { data: pr } = await admin.from("profiles").select("name").eq("id", me.id).maybeSingle();
      const r = render(c, "preview", String(pr?.name || ""), new Date(), { apps: await appsInfo() });
      return json({ ok: true, subject: c.subject, html: r.html.replaceAll(`${FN_URL}?o=preview`, "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7") });
    }
    if (me && b.draft) {
      const { data: ups } = await admin.from("site_updates").select("title,body,created_at").eq("active", true).gt("created_at", new Date(Date.now() - 8 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(6);
      return json({ ok: true, draft: draftFrom(ups || []) });
    }
    if (me && b.test) {
      if (!KEY) return json({ error: "no_key" }, 400);
      const { data: c } = await admin.from("email_campaigns").select("*").eq("id", String(b.test)).maybeSingle();
      if (!c) return json({ error: "not_found" }, 404);
      const { count } = await admin.from("email_sends").select("id", { count: "exact", head: true }).eq("test", true).gt("sent_at", new Date(Date.now() - 3600e3).toISOString());
      if ((count || 0) >= 10) return json({ error: "rate" }, 429);
      const to = String(b.to || me.email || "").trim().toLowerCase();
      if (!/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json({ error: "bad_email" }, 400);
      const { data: pr } = await admin.from("profiles").select("name").eq("id", me.id).maybeSingle();
      const { data: row, error } = await admin.from("email_sends").insert({ campaign_id: c.id, user_id: me.id, email: to, test: true, status: "queued" }).select("id,token").single();
      if (error) return json({ error: error.message }, 500);
      try {
        const [r] = await resendBatch(KEY, [mailFor(cfg, c, { token: row.token, email: to, name: String(pr?.name || "") }, await appsInfo(), true)], "test-" + row.token);
        await admin.from("email_sends").update({ status: "sent", provider_id: r?.id || "" }).eq("id", row.id);
        return json({ ok: true, to });
      } catch (e) {
        await admin.from("email_sends").update({ status: "failed", error: String((e as Error).message).slice(0, 300) }).eq("id", row.id);
        return json({ error: String((e as Error).message) }, 502);
      }
    }

    if (me && b.intro) { const [body, st] = await sendIntro(admin, cfg, KEY, me, b.intro as Record<string, unknown>); return json(body, st); }
    if (me && b.intro_preview) {
      const o = b.intro_preview as Record<string, unknown>;
      const r = introRender("preview", { name: String(o.name || ""), note: String(o.note || ""), from_name: introSender(cfg, o).from_name, biz: o.consent === "biz" });
      return json({ ok: true, subject: adSubject(INTRO_SUBJECT), html: r.html.replaceAll(`${FN_URL}?o=preview`, "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7") });
    }
    if (me && b.reply) { const [body, st] = await sendReply(admin, cfg, KEY, me, b.reply); return json(body, st); }

    // --- הריצה: טיוטה אוטומטית, הפעלה בזמן, שליחה במנות ---
    const now = new Date();
    const il = ilParts(now);
    const notes: string[] = [];
    // 🚨 התראות חריגות לצוות (staff_alert_log): במייל מיד — גם בלילה ובלי מכסת המייל השבועי, רק לא בשבת וביום טוב
    if (KEY && !holyNow(now)) {
      const r = await staffAlertMails(admin, KEY);
      if (r) notes.push(r);
    }
    // א. טיוטה אוטומטית (ביום שנקבע, מ-09:00) — המנהל מקבל התראה ויכול לערוך עד יום השליחה
    if (cfg.auto && il.day === cfg.draft_day && il.hour >= 9) {
      const { count } = await admin.from("email_campaigns").select("id", { count: "exact", head: true }).eq("auto", true).gt("created_at", new Date(Date.now() - 5 * 864e5).toISOString());
      if (!count) {
        const { data: ups } = await admin.from("site_updates").select("title,body,created_at").eq("active", true).gt("created_at", new Date(Date.now() - 8 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(6);
        if ((ups || []).length || !cfg.skip_empty) {
          const d = draftFrom(ups || []);
          const at = nextSendAt(cfg, now);
          const { error } = await admin.from("email_campaigns").insert({ ...d, status: "scheduled", send_at: at.toISOString(), auto: true, created_by: null, note: "טיוטה אוטומטית" });
          if (!error) {
            notes.push("draft");
            await admin.rpc("email_admin_push", { p_title: "📧 טיוטת המייל השבועי מוכנה", p_body: "אפשר לערוך, להוסיף צילומי מסך או לבטל בבק אופיס ← 📧 מייל שבועי. היא תישלח לבד בזמן שנקבע." });
          }
        } else notes.push("no updates this week");
      }
    }
    // ב. מייל מתוזמן שהגיע זמנו → בשליחה (הקודם, אם עוד לא הגיע לכולם, נסגר — המייל החדש עדכני יותר)
    // ("*" ולא "id,continues" — כדי שהשליחה תמשיך לעבוד גם לפני שמריצים את קוד ה-SQL שמוסיף את continues)
    const { data: due } = await admin.from("email_campaigns").select("*").eq("status", "scheduled").lte("send_at", now.toISOString()).order("send_at", { ascending: false }).limit(1);
    if (due?.length) {
      // מייל שממשיך מאיפה שמייל קודם נעצר — הקודם (גם אם הושהה) נסגר, והחדש ממשיך לשאר המשתמשים מאותו מקום בתור
      if (due[0].continues) await admin.from("email_campaigns").update({ status: "done", finished_at: now.toISOString(), note: "נעצר — ממשיך במייל חדש" }).eq("id", due[0].continues).in("status", ["sending", "paused"]);
      await admin.from("email_campaigns").update({ status: "done", finished_at: now.toISOString(), note: "הוחלף במייל חדש יותר" }).eq("status", "sending");
      await admin.from("email_campaigns").update({ status: "sending", started_at: now.toISOString() }).eq("id", due[0].id);
      notes.push("started");
    }
    const { data: cur } = await admin.from("email_campaigns").select("*").eq("status", "sending").maybeSingle();
    let sent = 0, failed = 0;
    const why = sendWindow(cfg, now, !isCron);
    if (!cur) notes.push("nothing to send");
    else if (!KEY) notes.push("no RESEND_API_KEY");
    else if (why) notes.push("window: " + why);
    else {
      const counts = ((await admin.rpc("email_counts")).data || {}) as { today?: number; month?: number };
      let budget = Math.min(cfg.day_cap - (counts.today || 0), cfg.month_cap - (counts.month || 0));
      if (budget <= 0) notes.push("cap reached");
      while (budget > 0) {
        const n = Math.min(budget, 100);
        const { data: who, error: pe } = await admin.rpc("email_pick", { p_campaign: cur.id, p_limit: n, p_gap: true, p_order: cfg.order });
        if (pe) { notes.push("pick: " + pe.message); break; }
        if (!who?.length) break;
        const rows = (who as { user_id: string; email: string; name: string }[]).map((w) => ({ campaign_id: cur.id, user_id: w.user_id, email: w.email, status: "queued" }));
        const { data: ins, error: ie } = await admin.from("email_sends").insert(rows).select("id,token,user_id,email");
        if (ie) { notes.push("insert: " + ie.message); break; }
        if (!ins?.length) break;
        const apps = await appsInfo();
        const names = new Map((who as { user_id: string; name: string }[]).map((w) => [w.user_id, w.name]));
        try {
          const res = await resendBatch(KEY, ins.map((r: { token: string; email: string; user_id: string }) => mailFor(cfg, cur, { token: r.token, email: r.email, name: names.get(r.user_id) || "" }, apps)), "run-" + ins[0].token);
          for (let i = 0; i < ins.length; i++) {
            await admin.from("email_sends").update({ status: res[i]?.id ? "sent" : "failed", provider_id: res[i]?.id || "", sent_at: new Date().toISOString(), error: res[i]?.id ? "" : "no id" }).eq("id", ins[i].id);
            if (res[i]?.id) sent++; else failed++;
          }
        } catch (e) {
          // השליחה נכשלה כולה — מוחקים את השורות כדי לנסות שוב בשעה הבאה
          await admin.from("email_sends").delete().in("id", ins.map((r: { id: number }) => r.id));
          await admin.from("email_state").update({ last_error: String((e as Error).message).slice(0, 300), last_run: now.toISOString() }).eq("id", 1);
          return json({ ok: false, error: String((e as Error).message), sent });
        }
        budget -= ins.length;
        if (who.length < n) break;
      }
      // הגיע לכולם? (בלי לחכות לשבוע)
      const { data: left } = await admin.rpc("email_pick", { p_campaign: cur.id, p_limit: 1, p_gap: false });
      if (!left?.length) { await admin.from("email_campaigns").update({ status: "done", finished_at: new Date().toISOString() }).eq("id", cur.id); notes.push("campaign done"); }
      else if (!sent && budget > 0) notes.push("waiting: weekly gap"); // כל מי שנשאר קיבל מייל אחר ב-6 הימים האחרונים
    }
    // ג. גרסה חדשה לאפליקציה לאנדרואיד — מייל למי שעוקב (באותן שעות, ובתוך אותה מכסה)
    if (KEY && !sendWindow(cfg, now, !isCron)) {
      const counts = ((await admin.rpc("email_counts")).data || {}) as { today?: number; month?: number };
      sent += await appRelease(admin, cfg, KEY, Math.min(cfg.day_cap - (counts.today || 0), cfg.month_cap - (counts.month || 0)), notes);
    }
    await admin.from("email_state").update({ last_run: now.toISOString(), ...(isCron ? { last_cron: now.toISOString() } : {}), ...(sent ? { last_sent: now.toISOString(), last_error: "" } : {}), last_note: notes.join(" · ").slice(0, 300) }).eq("id", 1);
    return json({ ok: true, sent, failed, notes });
  } catch (e) {
    console.error("email", e);
    return json({ error: "server" }, 500);
  }
});
