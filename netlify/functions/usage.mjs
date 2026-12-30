// Counts free (guest) conversions per day, per network address, so that
// switching browsers on the same computer does not give extra free uses.
// Runs as a Netlify Function at  /api/usage
import { getStore } from "@netlify/blobs";

const LIMIT = Number(process.env.GUEST_DAILY_LIMIT) || 5;   // keep equal to "uses" in index.html
const SALT = process.env.USAGE_SALT || "set-USAGE_SALT-in-netlify";

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

// IPv6 devices rotate the second half of their address, so use the /64 network instead.
function networkOf(ip) {
  if (ip.startsWith("::ffff:")) return ip.slice(7);
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return full.slice(0, 4).map((x) => x.padStart(4, "0")).join(":");
}

// Only a scrambled value is stored, never the address itself.
async function scramble(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

// Delete counters from earlier days so nothing is kept longer than needed.
async function cleanup(store, today) {
  const { blobs } = await store.list();
  for (const b of blobs) if (!b.key.startsWith(today)) await store.delete(b.key);
}

export default async (req, context) => {
  if (req.method === "GET") return json({ ok: true, limit: LIMIT });          // health check, counts nothing
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const action = body && body.action;
  if (action !== "consume" && action !== "check") return json({ error: "Bad request" }, 400);

  const today = new Date().toISOString().slice(0, 10);                         // resets at midnight UTC
  const ip = context.ip || req.headers.get("x-nf-client-connection-ip") || "unknown";
  const key = `${today}/${await scramble(`${SALT}|${today}|${networkOf(ip)}`)}`;

  const store = getStore("guest-usage");
  const rec = (await store.get(key, { type: "json" })) || { n: 0 };

  if (action === "check") return json({ allowed: rec.n < LIMIT, used: rec.n, limit: LIMIT });
  if (rec.n >= LIMIT) return json({ allowed: false, used: rec.n, limit: LIMIT });

  rec.n += 1;
  await store.setJSON(key, rec);
  if (Math.random() < 0.02) { try { await cleanup(store, today); } catch {} }
  return json({ allowed: true, used: rec.n, limit: LIMIT });
};

export const config = { path: "/api/usage" };
