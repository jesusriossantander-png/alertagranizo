# Alerta Granizo

Aviso de granizo cerca de tu ubicación (GPS), con el radar de la Dirección de Contingencias Climáticas (DCC) de Mendoza. Avisa también con el celular bloqueado.

**Sitio:** https://alertagranizo.pages.dev

## Cómo funciona

- **Radar DCC (fuente principal):** cada ~5 minutos se lee el mosaico público `latest.gif` de la red de radares de la DCC. Los colores se pasan a dBZ y los píxeles a lat/lon. El origen de la imagen es el radar de Cruz Negra (Tupungato).
  - ≥ 45 dBZ en tu radio → **Atención** (lluvia fuerte)
  - ≥ 54 dBZ → **Riesgo de granizo** (notificación)
  - ≥ 57 dBZ → **Granizo probable** (notificación insistente + alarma si la app está abierta)
  - También avisa si un núcleo ≥ 57 dBZ está a menos de 2 radios y se acerca. Calcula velocidad y tiempo de llegada.
- **Satélite GOES-19 (respaldo):** si el radar no tiene datos recientes (más de 30 min), la app usa la temperatura de topes nubosos de NASA GIBS.
- **Avisos con la app cerrada:** Web Push. GitHub Actions llama a `/api/cron` cada 5 minutos; el servidor revisa el radar para cada celular suscripto y manda el aviso. Las claves VAPID se generan solas y quedan en KV: no hay secretos en el repo.

## Estructura

```
public/            app (PWA): index.html, sw.js, manifest, ícono
functions/api/     Cloudflare Pages Functions
  check.js         riesgo por radar para un punto
  subscribe.js     alta/baja de avisos push
  cron.js          revisión periódica y envío de avisos
  alert.js         texto del último aviso (lo pide el service worker)
  vapid.js         clave pública para suscribirse
functions/_lib/    lectura del radar, push, decodificador GIF (omggif, MIT)
.github/workflows/cron.yml   dispara /api/cron cada 5 min
```

## Puesta en marcha en Cloudflare (una sola vez)

1. Entrar a https://dash.cloudflare.com (crear cuenta gratis si no hay).
2. **Storage & Databases → KV → Create namespace**, nombre `alertagranizo`.
3. **Workers & Pages → Create → Pages → Connect to Git** y elegir este repo.
   - Project name: `alertagranizo` (eso da `alertagranizo.pages.dev`)
   - Framework preset: *None* · Build command: *(vacío)* · Build output directory: `public`
4. Ya creado el proyecto: **Settings → Bindings → Add → KV namespace**. Variable name: `KV`, namespace: `alertagranizo`. Guardar.
5. **Deployments → Retry deployment** (para que tome el KV).
6. Probar `https://alertagranizo.pages.dev/api/check?lat=-33.04&lon=-68.88&r=20`: tiene que devolver un JSON.

El aviso automático arranca solo: GitHub Actions ejecuta la revisión cada 5 minutos (pestaña *Actions* del repo).

## Uso en el celular

1. Abrir https://alertagranizo.pages.dev en Chrome (Android) o Safari (iPhone).
2. **Agregar a pantalla principal.** En iPhone es obligatorio para recibir avisos (iOS 16.4 o más nuevo).
3. Abrir desde el ícono, tocar **Usar mi GPS** y aceptar ubicación y notificaciones.

El punto vigilado es el último GPS tomado: si te movés, volvé a tocar "Usar mi GPS".

## Límites

- El radar de la DCC opera sobre todo en temporada de granizo y días de tormenta. Fuera de eso se usa el satélite, que tiene 30–40 min de demora y es menos preciso.
- La georreferencia se calibró sobre los ejes de la imagen: error estimado de pocos km.
- GitHub puede demorar algunos minutos las tareas programadas.
- Es una herramienta de aviso personal; no reemplaza los avisos oficiales del SMN ni de Defensa Civil.

Datos: Dirección de Agricultura y Contingencias Climáticas, Gobierno de Mendoza · NASA GIBS / NOAA GOES-19 · © OpenStreetMap.
