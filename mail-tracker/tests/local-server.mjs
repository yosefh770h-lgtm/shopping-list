// שרת מקומי עם זיכרון במקום מסד נתונים, לבדיקות בלבד
import http from "node:http";
import { createHash } from "node:crypto";
import { createHandler } from "../server/core.js";

export function memoryStore(key) {
  const m = new Map(); let ev = [];
  return {
    keyHash: async () => (key ? createHash("sha256").update(key).digest("hex") : ""),
    ping: async () => {}, upsert: async (x) => void m.set(x.token, { ...m.get(x.token), ...x }), find: async (t) => m.get(t) ?? null,
    countEvents: async (t) => ev.filter((e) => e.token === t).length,
    addEvent: async (e) => void ev.push({ at: new Date().toISOString(), ...e }),
    list: async (owner, n) => [...m.values()].filter((x) => x.owner === owner).sort((a, b) => b.sent_at.localeCompare(a.sent_at)).slice(0, n).map((x) => ({ ...x, events: ev.filter((e) => e.token === x.token) })),
    all: () => [...m.values()].map((x) => ({ ...x, events: ev.filter((e) => e.token === x.token) })), // לבדיקות
    remove: async (t) => { m.delete(t); ev = ev.filter((e) => e.token !== t); },
    purge: async (d) => { for (const [t, x] of m) if (x.sent_at < d) m.delete(t); },
  };
}
export async function start(store) {
  const handle = createHandler({ store });
  const srv = http.createServer(async (q, s) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    const r = await handle(new Request("http://localhost" + q.url, { method: q.method, headers: q.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((r) => srv.listen(0, "localhost", r));
  return { base: `http://localhost:${srv.address().port}`, store, close: () => { srv.closeAllConnections(); srv.close(); } };
}
