// Minimal service worker: makes the app installable and lets the shell open offline.
// API calls are never cached.
const CACHE = 'agents-dialpad-shell-v49';
const PDFJS_CACHE = 'pdfjs-4.10.38-r4';
const XTERM_CACHE = 'xterm-6.0.0-r1';
const SHELL = ['/', '/style.css', '/markdown.js', '/files_util.js', '/render_util.js', '/gestures.js', '/pdf_util.js', '/terminal_util.js', '/subagents_util.js', '/app.js', '/manifest.webmanifest', '/icon-180.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/logo-mark.svg', '/logo-lockup.svg', '/favicon.ico', '/launch-1290x2796-dark.png', '/launch-1290x2796-light.png', '/launch-2796x1290-dark.png', '/launch-2796x1290-light.png', '/launch-1179x2556-dark.png', '/launch-1179x2556-light.png', '/launch-2556x1179-dark.png', '/launch-2556x1179-light.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  const allowed = [CACHE, PDFJS_CACHE, XTERM_CACHE];
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !allowed.includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/push-action')) return;

  // Runtime cache for /vendor/xterm/* (the terminal): cache on first use, cache-first afterwards
  if (url.pathname.startsWith('/vendor/xterm/')) {
    e.respondWith(
      caches.open(XTERM_CACHE).then(async (cache) => {
        const cached = await cache.match(e.request);
        if (cached) return cached;
        const resp = await fetch(e.request);
        if (resp && resp.status === 200 && /javascript|css/.test(resp.headers.get('content-type') || '')) {
          cache.put(e.request, resp.clone());
        }
        return resp;
      })
    );
    return;
  }

  // Runtime cache for /vendor/pdfjs/*: cache on first use, cache-first afterwards
  if (url.pathname.startsWith('/vendor/pdfjs/')) {
    e.respondWith(
      caches.open(PDFJS_CACHE).then(async (cache) => {
        const cached = await cache.match(e.request);
        if (cached) return cached;
        const resp = await fetch(e.request);
        // Only keep real JavaScript; a text/plain copy would break the module import forever.
        if (resp && resp.status === 200 && /javascript/.test(resp.headers.get('content-type') || '')) {
          cache.put(e.request, resp.clone());
        }
        return resp;
      })
    );
    return;
  }

  // Navigation requests: network with offline fallback to cached '/'
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then((resp) => {
        const copy = resp.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return resp;
      }).catch(async () => {
        const cached = await caches.match(e.request);
        return cached || caches.match('/');
      })
    );
    return;
  }

  // Stale-while-revalidate for static shell assets
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(e.request);
      const fetchPromise = fetch(e.request, { cache: 'no-cache' }).then((resp) => {
        if (resp && resp.status === 200) {
          cache.put(e.request, resp.clone());
        }
        return resp;
      }).catch(() => null);

      return cached || (await fetchPromise) || caches.match(e.request);
    })
  );
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* ignore */ }
  const options = {
    body: d.body || '',
    tag: d.tag || 'agents-dialpad',
    data: { url: d.url || '/', approval: d.approval },
    icon: '/icon-192.png',
    badge: '/icon-192.png',
  };
  if (d.approval) {
    options.requireInteraction = true;
    options.actions = d.approval.can_allow
      ? [{ action: 'allow', title: 'Allow' }, { action: 'deny', title: 'Deny' }]
      : [{ action: 'deny', title: 'Deny' }, { action: 'open', title: 'Open' }];
  }
  // Always show a notification: browsers (Safari especially) penalise silent pushes.
  e.waitUntil(self.registration.showNotification(d.title || 'agents-dialpad', options));
});

self.addEventListener('notificationclick', (e) => {
  const notif = e.notification;
  const data = notif.data || {};
  const approval = data.approval;
  const tag = notif.tag || 'agents-dialpad';

  if ((e.action === 'allow' || e.action === 'deny') && approval) {
    notif.close();
    e.waitUntil((async () => {
      const allow = (e.action === 'allow');
      try {
        const res = await fetch('/push-action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat: approval.chat,
            req: approval.req,
            token: approval.token,
            allow: allow,
          }),
        });
        let msg = '';
        if (res.status === 200) {
          msg = allow ? 'Allowed' : 'Denied';
        } else if (res.status === 409) {
          msg = 'Already decided in the app';
        } else {
          msg = "Couldn't reach your computer. Open the app to decide.";
        }
        await self.registration.showNotification('agents-dialpad', {
          body: msg,
          tag: tag,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          data: { url: data.url || '/' },
        });
      } catch (err) {
        await self.registration.showNotification('agents-dialpad', {
          body: "Couldn't reach your computer. Open the app to decide.",
          tag: tag,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          data: { url: data.url || '/' },
        });
      }
    })());
    return;
  }

  notif.close();
  const url = new URL(data.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) { if ('focus' in w) { try { await w.navigate(url); } catch { /* ignore */ } return w.focus(); } }
    return clients.openWindow(url);
  })());
});
