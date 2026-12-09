// Service worker: app instalable + avisos con la app cerrada o el celular bloqueado.
const CACHE = "granizo-v4";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "badge-96.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;   // datos siempre en vivo
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});

// Push: el servidor manda un aviso vacío; acá se pide el texto y se muestra.
self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let n = { title: "Alerta Granizo", body: "Abrí la app para ver el estado del radar.", level: 2 };
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const r = await fetch("/api/alert", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub && sub.endpoint }) });
      if (r.ok) n = await r.json();
    } catch (err) {}
    const strong = n.level >= 3;
    await self.registration.showNotification(n.title, {
      body: n.body, icon: "/icon-192.png", badge: "/badge-96.png", tag: n.test ? "granizo-test-" + Date.now() : "granizo", renotify: true,
      requireInteraction: strong, vibrate: strong ? [800, 300, 800, 300, 1200] : [500, 250, 500],
      data: { level: n.level },
    });
  })());
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(cs => {
    for (const c of cs) if ("focus" in c) return c.focus();
    return self.clients.openWindow("./");
  }));
});
