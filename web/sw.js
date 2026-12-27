// Fone veikianti dalis: pranešimai telefone ir puslapis, kai nėra interneto. Duomenų ir puslapių ji nesaugo.
const OFFLINE = `<!doctype html><html lang="lt"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Nėra ryšio – SKELBORA</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;background:#0b2550;color:#fff;font:18px/1.5 system-ui,sans-serif;text-align:center}h1{margin:0}a{justify-self:center;padding:14px 22px;border-radius:12px;background:#ff6a13;color:#0b1a38;font-weight:700;text-decoration:none}</style>
<h1>Nėra interneto ryšio</h1><p>Patikrinkite ryšį ir bandykite dar kartą.</p><a href="">Bandyti dar kartą</a></html>`;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate' && !new URL(e.request.url).pathname.startsWith('/api/'))
    e.respondWith(
      fetch(e.request).catch(() => new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })),
    );
});
self.addEventListener('push', e => {
  let d = {};
  try {
    d = e.data.json();
  } catch {
    /* tuščias pranešimas */
  }
  const link = String(d.link ?? '');
  e.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window' });
      // Žmogus jau žiūri būtent į tą puslapį: ten naujiena atsirado pati.
      if (open.some(c => c.focused && c.url === new URL('/' + link, self.location.origin).href)) return;
      await self.registration.showNotification('SKELBORA', {
        body: String(d.body ?? 'Turite naujieną.'),
        icon: '/icon-192.png',
        badge: '/badge.png',
        tag: link || undefined,
        renotify: !!link,
        data: { link },
      });
    })(),
  );
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL('/' + (e.notification.data?.link ?? ''), self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(
    (async () => {
      const [c] = await self.clients.matchAll({ type: 'window' });
      if (!c) return self.clients.openWindow(url.href);
      await c.focus();
      c.postMessage({ go: (url.pathname + url.search).slice(1) });
    })(),
  );
});
