// Imagen del radar completo (PNG transparente) + sus límites geográficos.
//   /api/radar        -> JSON { imageTime, bounds, url }
//   /api/radar?png=1  -> la imagen PNG
import { RADAR_URL, radarRaster, encodePNG } from "../_lib/radar.js";

export async function onRequestGet({ request, waitUntil }) {
  const u = new URL(request.url);
  const cache = caches.default;
  const key = new Request(u.origin + "/api/radar?" + (u.searchParams.get("png") ? "png=1" : "meta=1"));
  const hit = await cache.match(key);
  if (hit) return hit;

  const res = await fetch(RADAR_URL, { headers: { "User-Agent": "AlertaGranizo/1.0 (uso personal; aviso de granizo)" }, cf: { cacheTtl: 120 } });
  if (!res.ok) return Response.json({ error: "Radar DCC no disponible" }, { status: 502 });
  const lm = res.headers.get("last-modified");
  const imageTime = lm ? new Date(lm).getTime() : Date.now();
  const r = radarRaster(await res.arrayBuffer());
  const headers = { "Cache-Control": "public, max-age=120" };
  const png = new Response(await encodePNG(r.w, r.h, r.rgba), { headers: { ...headers, "Content-Type": "image/png" } });
  const meta = Response.json({ imageTime, bounds: r.bounds, url: "/api/radar?png=1&t=" + imageTime }, { headers });
  waitUntil(Promise.all([
    cache.put(new Request(u.origin + "/api/radar?png=1"), png.clone()),
    cache.put(new Request(u.origin + "/api/radar?meta=1"), meta.clone()),
  ]));
  return u.searchParams.get("png") ? png : meta;
}
