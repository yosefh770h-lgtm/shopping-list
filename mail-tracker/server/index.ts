// Supabase Edge Function בשם mail-tracker. לפרוס עם "Verify JWT" כבוי:
// תמונת המעקב נטענת בלי משתמש, ושאר הנתיבים מוגנים במפתח (הגיבוב שלו בטבלה mt_config).
import { createHandler } from "./core.js";

const REST = Deno.env.get("SUPABASE_URL") + "/rest/v1/";
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { return ""; }
}
const KEY = serverKey();

async function db(path: string, method = "GET", body?: unknown, prefer = "return=minimal") {
  const headers: Record<string, string> = { apikey: KEY, "Content-Type": "application/json", Prefer: prefer };
  if (KEY.startsWith("eyJ")) headers.Authorization = "Bearer " + KEY;
  const r = await fetch(REST + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`db ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}

const store = {
  keyHash: async () => (await (await db("mt_config?select=key_hash&limit=1")).json())[0]?.key_hash ?? "",
  ping: async () => { await (await db("mt_messages?select=token&limit=1")).body?.cancel(); },
  upsert: async (m: unknown) => { await db("mt_messages?on_conflict=token", "POST", m, "resolution=merge-duplicates,return=minimal"); },
  find: async (t: string) => (await (await db(`mt_messages?select=owner,account&token=eq.${t}`)).json())[0] ?? null,
  countEvents: async (t: string) => (await (await db(`mt_events?select=id&token=eq.${t}&limit=200`)).json()).length,
  addEvent: async (e: unknown) => { await db("mt_events", "POST", e); },
  list: async (owner: string, n: number) => await (await db(`mt_messages?select=*,events:mt_events(kind,device,at)&owner=eq.${owner}&order=sent_at.desc&limit=${n}`)).json(),
  remove: async (t: string) => { await db(`mt_messages?token=eq.${t}`, "DELETE"); },
  purge: async (before: string) => { await db(`mt_messages?sent_at=lt.${encodeURIComponent(before)}`, "DELETE"); },
};

Deno.serve(createHandler({ store }));
