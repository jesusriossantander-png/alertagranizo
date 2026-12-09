// Datos abiertos que afinan el cálculo: isoterma de 0 °C (Open-Meteo) y rayos GLM GOES-19 (NOAA).
const GLM_URL = "https://github.com/jesusriossantander-png/alertagranizo/releases/download/data/glm.json";

/** Altura de la isoterma de 0 °C sobre el Gran Mendoza (m s.n.m.). Se renueva una vez por hora. */
export async function getFreezing(env) {
  const c = await env.KV.get("fl", "json");
  if (c && Date.now() - c.t < 60 * 60000) return c.v;
  try {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=-33.04&longitude=-68.88&hourly=freezing_level_height&forecast_days=1&timezone=UTC");
    const j = await r.json();
    const v = j.hourly.freezing_level_height[new Date().getUTCHours()];
    if (typeof v !== "number") throw 0;
    await env.KV.put("fl", JSON.stringify({ t: Date.now(), v }), { expirationTtl: 12 * 3600 });
    return v;
  } catch { return c ? c.v : null; }
}

/** Rayos de los últimos ~20 min: { t, flashes: [[lat, lon, edadMin], ...] } o null. */
export async function getFlashes() {
  try {
    const r = await fetch(GLM_URL, { cf: { cacheTtl: 60, cacheEverything: true } });
    if (!r.ok) return null;
    const j = await r.json();
    return j && Array.isArray(j.flashes) && typeof j.t === "number" ? j : null;
  } catch { return null; }
}

export async function getContext(env) {
  const [fl, glm] = await Promise.all([getFreezing(env), getFlashes()]);
  return { fl, glm };
}
