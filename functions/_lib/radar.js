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

/** Decodifica el GIF y devuelve las celdas con ≥ 45 dBZ: [[lat, lon, dbz, x, y], ...] */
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
    // Filtro anti-ecos de terreno: un núcleo real está dentro de una tormenta.
    // En un cuadrado de 9×9 px (~6 km) tiene que haber al menos 30 px con eco ≥ 20 dBZ.
    let around = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= PLOT.y0 && yy <= PLOT.y1 && xx >= PLOT.x0 && xx <= PLOT.x1 && Z[yy * w + xx] >= 20) around++;
    }
    if (around < 30) continue;
    const [lat, lon] = pxToLatLon(x, y);
    cells.push([+lat.toFixed(4), +lon.toFixed(4), z, x, y]);   // x,y = pixel (para dibujar zonas)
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

/* ===== Vista "radar completo": imagen transparente solo con los ecos (≥ 5 dBZ) ===== */
const ZRGB = { 5: [72, 61, 139], 10: [0, 90, 0], 20: [0, 112, 0], 30: [8, 127, 219], 35: [28, 71, 232], 36: [110, 13, 198],
  39: [200, 15, 134], 42: [192, 100, 135], 45: [210, 136, 59], 48: [250, 196, 49], 51: [255, 253, 1], 54: [254, 154, 88],
  57: [254, 95, 5], 60: [253, 52, 28], 65: [190, 190, 190], 70: [211, 211, 211] };

export function radarRaster(buf) {
  const gif = new GifReader(new Uint8Array(buf));
  const W = gif.width, H = gif.height;
  const src = new Uint8Array(W * H * 4);
  gif.decodeAndBlitFrameRGBA(0, src);
  const w = PLOT.x1 - PLOT.x0 + 1, h = PLOT.y1 - PLOT.y0 + 1;
  const Z = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = ((y + PLOT.y0) * W + x + PLOT.x0) * 4;
    Z[y * w + x] = dbz(src[p], src[p + 1], src[p + 2]);
  }
  // Rellena los huecos finos que dejan rutas y textos del mapa (2 pasadas, valor más frecuente alrededor).
  for (let pass = 0; pass < 2; pass++) {
    const fill = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (Z[y * w + x]) continue;
      const cnt = {}; let n = 0, best = 0, bv = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = (dx || dy) ? Z[(y + dy) * w + x + dx] : 0; if (!v) continue;
        n++; cnt[v] = (cnt[v] || 0) + 1; if (cnt[v] > best) { best = cnt[v]; bv = v; }
      }
      if (n >= 4) fill.push(y * w + x, bv);
    }
    for (let i = 0; i < fill.length; i += 2) Z[fill[i]] = fill[i + 1];
  }
  const out = new Uint8Array(w * h * 4);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const z = Z[y * w + x]; if (!z) continue;
    let n = 0;   // quita textos y líneas finas del mapa
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && Z[(y + dy) * w + x + dx]) n++;
    if (n < 3) continue;
    const c = ZRGB[z], o = (y * w + x) * 4;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
  }
  const [north, west] = pxToLatLon(PLOT.x0 - 0.5, PLOT.y0 - 0.5);
  const [south, east] = pxToLatLon(PLOT.x1 + 0.5, PLOT.y1 + 0.5);
  return { w, h, rgba: out, bounds: [[south, west], [north, east]] };
}

// Codificador PNG mínimo (RGBA, sin filtro) con CompressionStream.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
export async function encodePNG(w, h, rgba) {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", z), chunk("IEND", new Uint8Array())];
  const png = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0;
  for (const p of parts) { png.set(p, o); o += p.length; }
  return png;
}
