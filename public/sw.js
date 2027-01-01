// Ilova uchun: internet yo'qligida tushunarli xabar ko'rsatadi. Hech narsa keshlanmaydi.
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response("<meta charset=utf-8><meta name=viewport content='width=device-width'><h2>Internet yo'q</h2><p>Ulanishni tekshirib, qayta oching.</p>", { headers: { "content-type": "text/html; charset=utf-8" } })));
});
