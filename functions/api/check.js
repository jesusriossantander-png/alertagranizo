// Riesgo de granizo por radar DCC para un punto: /api/check?lat=..&lon=..&r=20
import { getRadar, assess, message, isStale, LEVELS } from "../_lib/radar.js";

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const lat = +u.searchParams.get("lat"), lon = +u.searchParams.get("lon");
  const r = Math.min(100, Math.max(5, +u.searchParams.get("r") || 20));
  if (!isFinite(lat) || !isFinite(lon)) return Response.json({ error: "Faltan lat/lon" }, { status: 400 });
  try {
    const radar = await getRadar(env);
    const prev = await env.KV.get("radar:prev", "json");
    let prevDist = null, minutes = 5;
    if (prev && prev.imageTime < radar.imageTime) {
      prevDist = assess(prev.cells, lat, lon, r).nearest;
      minutes = (radar.imageTime - prev.imageTime) / 60000;
    }
    const a = assess(radar.cells, lat, lon, r, prevDist, minutes);
    // Celdas cercanas para dibujar en el mapa (≥ 48 dBZ, hasta 3 radios)
    const near = radar.cells.filter(([la, lo, z]) => z >= 48 && Math.abs(la - lat) < r * 3 / 111 && Math.abs(lo - lon) < r * 3 / 93);
    return Response.json({
      source: "radar", stale: isStale(radar), imageTime: radar.imageTime,
      ...a, name: LEVELS[a.level].name, message: message(a, r), cells: near.slice(0, 4000),
      // Todas las zonas con granizo posible (≥ 54 dBZ) de la provincia, en pixeles del radar
      hail: radar.cells.filter(c => c[2] >= 54 && c.length >= 5).map(c => [c[3], c[4], c[2]]),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ source: "radar", error: e.message }, { status: 502 });
  }
}
