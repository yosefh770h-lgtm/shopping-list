// הלוגיקה של השרת, בלי תלות ב-Supabase — כדי שאפשר יהיה לבדוק אותה במחשב.
// store: keyHash, ping, find, upsert, countEvents, addEvent, list, remove, purge

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-tracker-key, x-tracker-space",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));
const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const MAX_EVENTS = 200; // לכל הודעה
export const SELF_WINDOW = 20_000; // פתיחה סמוך לצפייה של השולח עצמו נחשבת שלו
export const INSTANT = 8_000; // פתיחה מיד אחרי השליחה היא סריקה אוטומטית, לא אדם
export const KEEP_DAYS = 365;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

export function classify(ua) {
  ua = (ua || "").trim();
  if (/GoogleImageProxy/i.test(ua)) return { kind: "gmail", device: "Gmail" };
  if (/YahooMailProxy/i.test(ua)) return { kind: "open", device: "Yahoo" };
  // Apple Mail Privacy Protection טוען תמונות מראש, גם בלי שאיש פתח
  if (!ua || ua === "Mozilla/5.0") return { kind: "auto", device: ua ? "Apple Mail" : "" };
  if (/bot|crawl|spider|scan|preview|curl|wget|python|barracuda|mimecast|proofpoint|headless/i.test(ua)) return { kind: "auto", device: "סורק" };
  if (/Outlook|Microsoft Office/i.test(ua)) return { kind: "open", device: "Outlook" };
  if (/iPhone|iPad/i.test(ua)) return { kind: "open", device: "iPhone / iPad" };
  if (/Android/i.test(ua)) return { kind: "open", device: "Android" };
  if (/Windows/i.test(ua)) return { kind: "open", device: "Windows" };
  if (/Macintosh/i.test(ua)) return { kind: "open", device: "Mac" };
  return { kind: "open", device: "" };
}

// הופך אירועים גולמיים למצב אחד: read (נפתח) · maybe (רק טעינה אוטומטית) · none (לא זוהתה פתיחה)
export function summarize(msg, now = Date.now()) {
  const sent = Date.parse(msg.sent_at);
  const ev = (msg.events || []).map((e) => ({ ...e, t: Date.parse(e.at) }));
  const selfTimes = ev.filter((e) => e.kind === "self").map((e) => e.t);
  const opens = [];
  let auto = 0;
  for (const e of ev.sort((a, b) => a.t - b.t)) {
    if (e.kind === "self" || e.t < sent) continue;
    if (e.kind === "gmail" && selfTimes.some((s) => Math.abs(s - e.t) <= SELF_WINDOW)) continue;
    // Gmail: מחכים רגע, אולי יגיע דיווח שזה השולח עצמו
    if (e.kind === "gmail" && now - e.t < SELF_WINDOW) continue;
    if (e.kind === "auto" || e.t - sent < INSTANT) { auto++; continue; }
    opens.push({ at: new Date(e.t).toISOString(), device: e.device });
  }
  return {
    token: msg.token, account: msg.account || "", subject: msg.subject, recipients: msg.recipients, sentAt: new Date(sent).toISOString(),
    status: opens.length ? "read" : auto ? "maybe" : "none", opens,
  };
}

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// בשרת שמור רק הגיבוב של המפתח. בלי גיבוב תקין — הכול סגור
const validKey = async (given, hash) => !!given && /^[0-9a-f]{64}$/.test(hash || "") && (await sha256(given)) === hash;

const pixel = () =>
  new Response(GIF, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate, private, max-age=0", Pragma: "no-cache", Expires: "0" } });

export function createHandler({ store }) {
  return async function handle(req) {
    const path = new URL(req.url).pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    const p = path.match(/\/p\/([A-Za-z0-9_-]{22})\.gif$/);
    if (p) {
      // תמיד מחזירים תמונה תקינה — גם כשהמסד לא זמין
      if (req.method === "GET") {
        try {
          if (await store.find(p[1]) && await store.countEvents(p[1]) < MAX_EVENTS) {
            await store.addEvent({ token: p[1], ...classify(req.headers.get("user-agent")) });
          }
        } catch (e) { console.error("pixel", String(e)); }
      }
      return pixel();
    }

    const api = path.match(/\/api\/([a-z]+)$/)?.[1];
    if (!api) return json({ error: "not_found" }, 404);

    try {
      if (!(await validKey(req.headers.get("x-tracker-key"), await store.keyHash()))) return json({ error: "bad_key" }, 401);
      // המפתח הכללי רק מתיר להשתמש בשרת. את הנתונים פותח מפתח פרטי, שונה בכל דפדפן
      const space = req.headers.get("x-tracker-space") || "";
      if (!/^[A-Za-z0-9_-]{43}$/.test(space)) return json({ error: "old_version" }, 426);
      const owner = await sha256(space);
      if (req.method === "GET" && api === "ping") { await store.ping(); return json({ ok: true }); }
      if (req.method === "GET" && api === "messages") {
        const now = Date.now();
        return json({ messages: (await store.list(owner, 500)).map((m) => summarize(m, now)) });
      }
      if (req.method !== "POST") return json({ error: "not_found" }, 404);
      const text = await req.text();
      if (text.length > 100_000) return json({ error: "too_big" }, 413);
      let b;
      try { b = JSON.parse(text); } catch { return json({ error: "bad_json" }, 400); }
      if (!b || !TOKEN.test(b.token || "")) return json({ error: "bad_token" }, 400);
      const account = String(b.account ?? "").toLowerCase().slice(0, 320);
      const existing = await store.find(b.token);
      const mine = !!existing && existing.owner === owner;

      if (api === "register") {
        if (existing && !mine) return json({ error: "forbidden" }, 403);
        // רישום שהתעכב (לא היה אינטרנט) שומר על שעת השליחה האמיתית, אך לא על שעה עתידית
        const t = Math.min(Date.parse(b.sentAt) || Date.now(), Date.now());
        await store.upsert({
          token: b.token, owner, account,
          subject: String(b.subject ?? "").slice(0, 500),
          recipients: (Array.isArray(b.recipients) ? b.recipients : []).slice(0, 500).map((r) => String(r).slice(0, 320)),
          sent_at: new Date(t).toISOString(),
        });
        await store.purge(new Date(Date.now() - KEEP_DAYS * 864e5).toISOString());
        return json({ ok: true });
      }
      if (api === "self") {
        // מי שקיבל את ההודעה ויש לו גם את התוסף הוא נמען, לא השולח: הפתיחה שלו כן נספרת
        if (mine && (!account || !existing.account || account === existing.account)) await store.addEvent({ token: b.token, kind: "self", device: "" });
        return json({ ok: true });
      }
      if (api === "delete") { if (mine) await store.remove(b.token); return json({ ok: true }); }
      return json({ error: "not_found" }, 404);
    } catch (e) {
      console.error(api, String(e));
      return json({ error: "server" }, 500);
    }
  };
}
