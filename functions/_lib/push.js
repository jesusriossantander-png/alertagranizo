// Web Push sin librerías: VAPID (ES256) con WebCrypto y push sin contenido.
// El service worker, al recibir el push, pide el mensaje a /api/alert.
// Las claves VAPID se generan solas la primera vez y quedan guardadas en KV (no hay secretos en el repo).

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));

export async function vapidKeys(env) {
  let k = await env.KV.get("vapid:keys", "json");
  if (!k) {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
    k = { jwk, publicKey: b64u(raw) };
    await env.KV.put("vapid:keys", JSON.stringify(k));
  }
  return k;
}

async function vapidHeader(env, endpoint) {
  const k = await vapidKeys(env);
  const key = await crypto.subtle.importKey("jwk", k.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const aud = new URL(endpoint).origin;
  const unsigned = enc({ typ: "JWT", alg: "ES256" }) + "." +
    enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:alertagranizo@users.noreply.github.com" });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${k.publicKey}`;
}

/** Envía un push vacío. Devuelve el status HTTP (404/410 = suscripción vencida). */
export async function sendPush(env, subscription) {
  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: { Authorization: await vapidHeader(env, subscription.endpoint), TTL: "900", Urgency: "high", "Content-Length": "0" },
  });
  return res.status;
}

export async function subId(endpoint) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return b64u(h).slice(0, 22);
}
