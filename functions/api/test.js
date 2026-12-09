// Envía un aviso de prueba al celular que lo pide (máx. 1 cada 20 s).
import { subId, sendPush } from "../_lib/push.js";

export async function onRequestPost({ request, env }) {
  let b = {};
  try { b = await request.json(); } catch {}
  if (!b.endpoint) return Response.json({ error: "Falta endpoint" }, { status: 400 });
  const key = "sub:" + (await subId(b.endpoint));
  const rec = await env.KV.get(key, "json");
  if (!rec) return Response.json({ error: "Este celular no está suscripto. Tocá «Usar mi GPS»." }, { status: 404 });
  if (Date.now() - (rec.lastTest || 0) < 20 * 1000) return Response.json({ error: "Esperá 20 segundos entre pruebas." }, { status: 429 });
  rec.lastTest = Date.now();
  rec.lastAlert = { title: "✅ Prueba de Alerta Granizo", body: "Los avisos funcionan. Te vamos a avisar si hay granizo cerca de tu punto.", level: 2, test: true, time: Date.now() };
  await env.KV.put(key, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 60 });
  const st = await sendPush(env, rec.subscription);
  return Response.json({ ok: st < 300, status: st });
}
