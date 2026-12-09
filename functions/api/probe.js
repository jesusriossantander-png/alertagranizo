// TEMPORAL: inspecciona la página pública del radar DCC (solo ese host). Se borra después.
export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  const path = u.searchParams.get("p") || "/radar/web/";
  if (!/^\/radar\/[\w\-\/\.]*$/.test(path)) return new Response("no", { status: 400 });
  const r = await fetch("https://www2.contingencias.mendoza.gov.ar" + path, { headers: { "User-Agent": "Mozilla/5.0" } });
  const t = await r.text();
  return new Response(t.slice(0, 200000), { status: r.status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
