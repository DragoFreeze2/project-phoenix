const CACHE_NAME = 'project-phoenix-v35';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never pollute cache with transient Web Share Target query URLs (?share_title, ?share_text, ?share_url)
  const hasShareParams = Array.from(url.searchParams.keys()).some((k) => k.startsWith('share_'));
  if (hasShareParams) {
    event.respondWith(
      fetch(request).catch(() =>
        request.mode === 'navigate'
          ? caches.match('./index.html').then((cached) => cached || Response.error())
          : Response.error()
      )
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('./index.html').then((fallback) => fallback || Response.error());
          }
          return Response.error();
        })
      )
  );
});

self.addEventListener('push', (event) => {
  let title = 'Project Phoenix · Prayer Time';
  let body = '';
  let tag = 'phoenix-prayer';
  let url = './';

  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload && typeof payload === 'object') {
        if (typeof payload.title === 'string' && payload.title.trim()) {
          title = payload.title.trim();
        }
        if (typeof payload.body === 'string') {
          body = payload.body;
        }
        if (typeof payload.tag === 'string' && payload.tag.trim()) {
          tag = payload.tag.trim();
        }
        if (typeof payload.url === 'string' && payload.url.trim()) {
          url = payload.url.trim();
        }
      }
    } catch {
      try {
        const text = event.data.text();
        if (typeof text === 'string' && text.trim()) {
          body = text.trim();
        }
      } catch {
        // Keep default fallback title/body
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: tag || 'phoenix-prayer',
      renotify: true,
      data: { url: url || './' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && typeof event.notification.data.url === 'string' && event.notification.data.url) ||
    './';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
            return client.focus();
          }
        } catch {
          // Ignore malformed client URL
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
