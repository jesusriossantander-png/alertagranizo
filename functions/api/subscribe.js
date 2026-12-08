// Alta / actualización / baja de un celular para recibir avisos con la app cerrada.
import { subId } from "../_lib/push.js";

const bad = (m) => Response.json({ error: m }, { status: 400 });

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch { return bad("JSON inválido"); }
  const s = b.subscription;
  if (!s || typeof s.endpoint !== "string" || !s.endpoint.startsWith("https://")) return bad("Suscripción inválida");
  const lat = +b.lat, lon = +b.lon, radius = Math.min(100, Math.max(5, +b.radius || 20));
  if (!(lat > -56 && lat < -21 && lon > -74 && lon < -53)) return bad("Punto fuera de Argentina");
  const id = await subId(s.endpoint);
  const old = (await env.KV.get("sub:" + id, "json")) || {};
  const rec = { ...old, subscription: { endpoint: s.endpoint, keys: s.keys || {} }, lat, lon, radius, updated: Date.now() };
  if (old.lat !== lat || old.lon !== lon) { rec.lastLevel = 0; rec.lastDist = null; }
  await env.KV.put("sub:" + id, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 60 }); // 60 días sin abrir la app
  return Response.json({ ok: true, id });
}

export async function onRequestDelete({ request, env }) {
  let b;
  try { b = await request.json(); } catch { return bad("JSON inválido"); }
  if (!b.endpoint) return bad("Falta endpoint");
  await env.KV.delete("sub:" + (await subId(b.endpoint)));
  return Response.json({ ok: true });
}
