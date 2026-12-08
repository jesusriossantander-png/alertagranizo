// Lectura del mosaico público de radares de la Dirección de Contingencias Climáticas (DCC) de Mendoza.
// Imagen: https://www2.contingencias.mendoza.gov.ar/radar/latest.gif (707×842, escala en km y dBZ).
import { GifReader } from "./omggif.js";

export const RADAR_URL = "https://www2.contingencias.mendoza.gov.ar/radar/latest.gif";

// Georreferencia (calibrada sobre los ejes en km de la imagen).
// Origen (0,0) = radar de Cruz Negra, Tupungato (WMO 0-21010-0-732).
const ORIGIN = { lat: -33.4436, lon: -68.9655 };
const X0 = 207, Y0 = 415;          // pixel del origen
const PX_KM_X = 1.375, PX_KM_Y = 1.388;
const PLOT = { x0: 1, x1: 568, y0: 56, y1: 815 };   // área del mapa (sin leyenda ni textos)

// Escala de colores de la imagen -> dBZ (valor inferior de cada franja).
const SCALE = [
  [72, 61, 139, 5], [0, 90, 0, 10], [0, 112, 0, 20], [8, 127, 219, 30], [28, 71, 232, 35],
  [110, 13, 198, 36], [200, 15, 134, 39], [192, 100, 135, 42], [210, 136, 59, 45], [250, 196, 49, 48],
  [255, 253, 1, 51], [242, 244, 11, 51], [254, 154, 88, 54], [254, 95, 5, 57], [253, 52, 28, 60],
  [190, 190, 190, 65], [211, 211, 211, 70],
];

function dbz(r, g, b) {
  // Los grises altos (65–80 dBZ) se confunden con textos: solo se aceptan casi exactos.
  let best = 1e9, v = 0, gray = false;
  for (const c of SCALE) {
    const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
    if (d < best) { best = d; v = c[3]; gray = c[0] === c[1]; }
  }
  if (gray) return best <= 50 ? v : 0;
  return best <= 2500 ? v : 0;   // tolera la marca de agua semitransparente
}

export function pxToLatLon(x, y) {
  const xk = (x - X0) / PX_KM_X, yk = (Y0 - y) / PX_KM_Y;
  const lat = ORIGIN.lat + yk / 110.95;
  const lon = ORIGIN.lon + xk / (111.32 * Math.cos(ORIGIN.lat * Math.PI / 180));
  return [lat, lon];
}

/** Decodifica el GIF y devuelve las celdas con ≥ 45 dBZ: [[lat, lon, dbz], ...] */
export function decodeRadar(buf) {
  const gif = new GifReader(new Uint8Array(buf));
  const w = gif.width, h = gif.height;
  const rgba = new Uint8Array(w * h * 4);
  gif.decodeAndBlitFrameRGBA(0, rgba);
  const Z = new Uint8Array(w * h);
  for (let y = PLOT.y0; y <= PLOT.y1; y++) for (let x = PLOT.x0; x <= PLOT.x1; x++) {
    const p = (y * w + x) * 4;
    Z[y * w + x] = dbz(rgba[p], rgba[p + 1], rgba[p + 2]);
  }
  const cells = [];
  for (let y = PLOT.y0 + 1; y < PLOT.y1; y++) for (let x = PLOT.x0 + 1; x < PLOT.x1; x++) {
    const z = Z[y * w + x];
    if (z < 45) continue;
    // Filtro anti-ruido: al menos 3 vecinos con eco ≥ 42 dBZ.
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      if ((dx || dy) && Z[(y + dy) * w + x + dx] >= 42) n++;
    if (n < 3) continue;
    const [lat, lon] = pxToLatLon(x, y);
    cells.push([+lat.toFixed(4), +lon.toFixed(4), z]);
  }
  return { w, h, cells };
}

export function distKm(la1, lo1, la2, lo2) {
  const r = Math.PI / 180, dLa = (la2 - la1) * r, dLo = (lo2 - lo1) * r;
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
export function bearing(la1, lo1, la2, lo2) {
  const r = Math.PI / 180, y = Math.sin((lo2 - lo1) * r) * Math.cos(la2 * r);
  const x = Math.cos(la1 * r) * Math.sin(la2 * r) - Math.sin(la1 * r) * Math.cos(la2 * r) * Math.cos((lo2 - lo1) * r);
  return ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(((Math.atan2(y, x) / r + 360) % 360) / 45) % 8];
}

/** Evalúa el riesgo de granizo para un punto. prevDist: distancia del núcleo en la revisión anterior. */
export function assess(cells, lat, lon, radius, prevDist = null, minutes = 5) {
  let maxIn = 0, near54 = Infinity, near57 = Infinity, at = null;
  for (const [la, lo, z] of cells) {
    const d = distKm(lat, lon, la, lo);
    if (d <= radius && z > maxIn) maxIn = z;
    if (z >= 54 && d < near54) { near54 = d; at = [la, lo]; }
    if (z >= 57 && d < near57) near57 = d;
  }
  // Tendencia del núcleo más cercano
  let speed = null, eta = null, trend = "";
  if (prevDist != null && isFinite(near54) && isFinite(prevDist) && minutes > 0) {
    speed = (prevDist - near54) * 60 / minutes;      // km/h (+ = se acerca)
    if (speed > 5) {
      trend = near54 > radius ? "se acerca" : "sobre tu zona";
      if (near54 > radius) eta = Math.max(1, Math.round((near54 - radius) / speed * 60));
    } else if (speed < -5) trend = "se aleja"; else trend = "estacionaria";
  }
  const approaching = speed != null && speed > 5;
  let level = 0;
  if (maxIn >= 57) level = 3;
  else if (maxIn >= 54 || (near57 <= 2 * radius && approaching)) level = 2;
  else if (maxIn >= 45 || near54 <= 2 * radius) level = 1;
  return {
    level, maxIn,
    nearest: isFinite(near54) ? +near54.toFixed(1) : null,
    dir: at ? bearing(lat, lon, at[0], at[1]) : null,
    core: at, speed: speed == null ? null : Math.round(speed), eta, trend,
  };
}

export const LEVELS = [
  { name: "SIN RIESGO", txt: "No hay tormentas fuertes cerca de tu punto." },
  { name: "ATENCIÓN", txt: "Hay tormentas con lluvia fuerte cerca." },
  { name: "RIESGO DE GRANIZO", txt: "Tormenta con posible granizo cerca de tu punto." },
  { name: "GRANIZO PROBABLE", txt: "Núcleo con granizo probable sobre tu zona." },
];

export function message(a, radius) {
  let m = LEVELS[a.level].txt;
  if (a.nearest != null && a.level >= 1) {
    m += ` Núcleo de granizo a ${a.nearest < 1 ? "menos de 1" : Math.round(a.nearest)} km al ${a.dir}.`;
    if (a.trend === "se acerca") m += ` Se acerca a ~${a.speed} km/h${a.eta ? `, llegaría en ~${a.eta} min` : ""}.`;
    else if (a.trend === "se aleja") m += " Se está alejando.";
    else if (a.trend === "estacionaria") m += " Casi sin moverse.";
  }
  return m;
}

/** Descarga (con caché de 4 min en KV) y analiza el radar. */
export async function getRadar(env, force = false) {
  const cached = await env.KV.get("radar:latest", "json");
  if (!force && cached && Date.now() - cached.fetched < 4 * 60 * 1000) return cached;
  const res = await fetch(RADAR_URL, { headers: { "User-Agent": "AlertaGranizo/1.0 (uso personal; aviso de granizo)" }, cf: { cacheTtl: 120 } });
  if (!res.ok) throw new Error("Radar DCC no disponible (" + res.status + ")");
  const lm = res.headers.get("last-modified");
  const imageTime = lm ? new Date(lm).getTime() : Date.now();
  const { cells } = decodeRadar(await res.arrayBuffer());
  const data = { fetched: Date.now(), imageTime, cells };
  if (cached && cached.imageTime !== imageTime) await env.KV.put("radar:prev", JSON.stringify(cached), { expirationTtl: 3600 });
  await env.KV.put("radar:latest", JSON.stringify(data), { expirationTtl: 3600 });
  return data;
}

/** Radar viejo (> 30 min): radares apagados o sin actualizar. */
export const isStale = (r) => Date.now() - r.imageTime > 30 * 60 * 1000;
