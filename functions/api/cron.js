// Revisión periódica (cada ~5 min, la dispara GitHub Actions): lee el radar y avisa a cada celular suscripto.
import { getRadar, assess, message, isStale, LEVELS } from "../_lib/radar.js";
import { sendPush } from "../_lib/push.js";

export async function onRequest({ env }) {
  // Evita corridas superpuestas o demasiado seguidas (máx. 1 cada 3 min).
  const last = +(await env.KV.get("cron:last")) || 0;
  if (Date.now() - last < 3 * 60 * 1000) return Response.json({ skipped: true });
  await env.KV.put("cron:last", String(Date.now()));

  const radar = await getRadar(env, true);
  if (isStale(radar)) return Response.json({ stale: true, imageTime: radar.imageTime });

  let sent = 0, checked = 0, removed = 0, cursor;
  do {
    const list = await env.KV.list({ prefix: "sub:", cursor });
    for (const k of list.keys) {
      const rec = await env.KV.get(k.name, "json");
      if (!rec) continue;
      checked++;
      const minutes = rec.lastCheck ? (radar.imageTime - rec.lastCheck) / 60000 : 5;
      const a = assess(radar.cells, rec.lat, rec.lon, rec.radius, rec.lastCheck && minutes > 0 && minutes < 30 ? rec.lastDist : null, minutes);
      const now = Date.now();
      const rising = a.level > (rec.lastLevel || 0);
      const repeat = a.level >= 2 && now - (rec.lastNotify || 0) > 30 * 60 * 1000;
      if (a.level >= 2 && (rising || repeat)) {
        rec.lastAlert = { title: (a.level === 3 ? "⚠️ " : "") + LEVELS[a.level].name, body: message(a, rec.radius), level: a.level, time: now };
        const st = await sendPush(env, rec.subscription);
        if (st === 404 || st === 410) { await env.KV.delete(k.name); removed++; continue; }
        if (st < 300) { sent++; rec.lastNotify = now; }
      }
      rec.lastLevel = a.level; rec.lastDist = a.nearest; rec.lastCheck = radar.imageTime;
      await env.KV.put(k.name, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 60 });
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);

  return Response.json({ imageTime: radar.imageTime, cells: radar.cells.length, checked, sent, removed });
}
