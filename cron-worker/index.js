// Reloj de Alerta Granizo: cada 2 minutos pide la revisión del radar.
const URL_CRON = "https://alertagranizo.pages.dev/api/cron";

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      fetch(URL_CRON, { headers: { "user-agent": "alertagranizo-cron" } })
        .then(async (r) => console.log(r.status, (await r.text()).slice(0, 200)))
        .catch((e) => console.log("error", String(e)))
    );
  },
  async fetch() {
    return new Response("alertagranizo-cron ok");
  },
};
