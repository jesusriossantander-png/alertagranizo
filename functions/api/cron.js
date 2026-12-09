// Revisión periódica (la dispara GitHub Actions cada ~5 min): lee el radar y avisa a cada celular suscripto.
import { getRadar, assess, message, isStale, LEVELS } from "../_lib/radar.js";
import { getContext } from "../_lib/context.js";
import { sendPush } from "../_lib/push.js";

export async function onRequest({ env }) {
  const [radar, ctx] = await Promise.all([getRadar(env, 2 * 60 * 1000), getContext(env)]);
  if (isStale(radar)) return Response.json({ stale: true, imageTime: radar.imageTime });

  let sent = 0, checked = 0, removed = 0, cursor;
  do {
    const list = await env.KV.list({ prefix: "sub:", cursor });
    for (const k of list.keys) {
      const rec = await env.KV.get(k.name, "json");
      if (!rec) continue;
      checked++;
      if (rec.lastCheck === radar.imageTime) continue;            // esta imagen ya se evaluó
      const a = assess(radar, rec.lat, rec.lon, rec.radius, ctx);
      const now = Date.now(), prevLevel = rec.lastLevel || 0;
      const rising = a.level > prevLevel;
      const repeat = a.level >= 2 && now - (rec.lastNotify || 0) > 30 * 60 * 1000;
      let dirty = a.level !== prevLevel;
      if (a.level >= 2 && (rising || repeat)) {
        rec.lastAlert = { title: (a.level === 3 ? "⚠️ " : "") + LEVELS[a.level].name, body: message(a), level: a.level, time: now };
        const st = await sendPush(env, rec.subscription);
        if (st === 404 || st === 410) { await env.KV.delete(k.name); removed++; continue; }
        if (st < 300) { sent++; rec.lastNotify = now; }
        dirty = true;
      }
      // Solo se escribe cuando algo cambió (cuida el cupo diario gratuito de KV)
      if (dirty) { rec.lastLevel = a.level; rec.lastCheck = radar.imageTime; await env.KV.put(k.name, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 60 }); }
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);

  return Response.json({ imageTime: radar.imageTime, cells: radar.cells.length, fl: ctx.fl, glm: ctx.glm ? ctx.glm.flashes.length : null, checked, sent, removed });
}
