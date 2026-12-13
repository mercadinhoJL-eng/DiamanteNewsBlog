const CACHE = 'dn-v10';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(['/css/style.css', '/js/app.js', '/icons/icon-192.png']))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Arquivos estáticos: usa o cache e atualiza em segundo plano
  if (/^\/(css|js|icons)\//.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req)
          .then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          })
          .catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // Páginas: sempre da internet (conteúdo e login sempre atualizados)
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="background:#0b1220;color:#e8eefc;font-family:sans-serif;text-align:center;padding:40px"><h2>💎 Diamante News</h2><p>Você está sem internet. Tente novamente.</p>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          )
      )
    );
  }
});
