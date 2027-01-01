const CACHE_NAME = 'project-phoenix-v133';
const PRESERVED_CACHES = new Set([CACHE_NAME, 'phoenix-moodle-files-v1', 'phoenix-quran-fonts-v1', 'phoenix-models-v4']);
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './data/hisn_azkar.json',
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
      .then((keys) => Promise.all(keys.filter((k) => !PRESERVED_CACHES.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Cache ONNX Runtime Web WASM/MJS binaries in phoenix-models-v4 so Airplane Mode scans work 100% offline
  if (url.origin === 'https://cdn.jsdelivr.net' && url.pathname.startsWith('/npm/onnxruntime-web@')) {
    event.respondWith(
      caches.open('phoenix-models-v4').then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.status === 200) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          });
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Never pollute cache with transient Web Share Target or Moodle notification deep-link URLs
  const hasTransientParams = Array.from(url.searchParams.keys()).some(
    (k) => k.startsWith('share_') || k === 'moodleAlert' || k === 'building'
  );
  if (hasTransientParams) {
    event.respondWith(
      fetch(request).catch(() =>
        request.mode === 'navigate'
          ? caches.match('./index.html').then((cached) => cached || Response.error())
          : Response.error()
      )
    );
    return;
  }

  // Content-hashed Vite code-split chunks (/assets/*.js, /assets/*.mjs, /assets/*.css) are immutable:
  // serve cache-first so repeat opens and lazy building/PDF loads are instant (and work offline).
  const isHashedAsset = /\/assets\/.+\.(?:m?js|css)$/i.test(url.pathname);
  if (isHashedAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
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
  const rawTargetUrl =
    (event.notification.data && typeof event.notification.data.url === 'string' && event.notification.data.url) ||
    './';
  let resolvedUrl = rawTargetUrl;
  try {
    resolvedUrl = new URL(rawTargetUrl, self.location.href).href;
  } catch {
    resolvedUrl = './';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          if (new URL(client.url).origin === self.location.origin) {
            client.postMessage({ type: 'PHOENIX_OPEN_URL', url: resolvedUrl });
            const navigatePromise =
              'navigate' in client && typeof client.navigate === 'function'
                ? client.navigate(resolvedUrl).catch(() => client)
                : Promise.resolve(client);
            return navigatePromise.then((navigatedClient) => {
              const targetClient = navigatedClient || client;
              return 'focus' in targetClient ? targetClient.focus() : undefined;
            });
          }
        } catch {
          // Ignore malformed client URL
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(resolvedUrl);
      }
      return undefined;
    })
  );
});
