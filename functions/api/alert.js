// El service worker pide acá el texto de la notificación al recibir un push.
import { subId } from "../_lib/push.js";

export async function onRequestPost({ request, env }) {
  let b = {};
  try { b = await request.json(); } catch {}
  const rec = b.endpoint ? await env.KV.get("sub:" + (await subId(b.endpoint)), "json") : null;
  const n = rec && rec.lastAlert;
  return Response.json(n || { title: "Alerta Granizo", body: "Abrí la app para ver el estado del radar.", level: 2 });
}
