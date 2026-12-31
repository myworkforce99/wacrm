const CACHE_NAME = 'smartshift-offline-v2';
const OFFLINE_URL = '/offline';
const STATIC_ASSETS = ['/icon', '/icon-192x192.png'];

const FALLBACK_OFFLINE_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartShift CRM</title></head><body style="font-family:system-ui,-apple-system,sans-serif;background:#020617;color:#f8fafc;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px"><div style="max-width:400px;width:100%;text-align:center;background:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:32px 24px"><h1 style="margin:0 0 8px;font-size:20px">You are offline</h1><p style="margin:0 0 24px;color:#94a3b8;font-size:14px">Please check your internet connection and try again.</p><button onclick="window.location.reload()" style="width:100%;min-height:44px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-size:14px;font-weight:500;cursor:pointer">Try Reconnecting</button></div></body></html>';

function extractOfflineAssetUrls(html) {
  const urls = new Set(STATIC_ASSETS);
  const attrRegex =
    /<(?:link|script)\b[^>]+(?:href|src)=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = attrRegex.exec(html)) !== null) {
    const rawUrl = match[1].replace(/&amp;/g, '&');
    if (
      rawUrl.startsWith('/_next/static/css/') ||
      rawUrl.startsWith('/_next/static/chunks/') ||
      rawUrl.startsWith('/_next/static/media/')
    ) {
      urls.add(rawUrl);
    }
  }
  return Array.from(urls);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const offlineResponse = await fetch(
        new Request(OFFLINE_URL, { cache: 'reload' })
      );
      if (!offlineResponse.ok) {
        throw new Error(
          `Failed to cache offline fallback (${offlineResponse.status})`
        );
      }

      await cache.put(OFFLINE_URL, offlineResponse.clone());

      // Pre-cache the stylesheets, scripts, and icons referenced by /offline
      // so the offline screen stays styled and interactive without network.
      const html = await offlineResponse.text();
      const assetUrls = extractOfflineAssetUrls(html);
      await Promise.allSettled(
        assetUrls.map(async (assetUrl) => {
          const res = await fetch(new Request(assetUrl, { cache: 'reload' }));
          if (res.ok) {
            await cache.put(assetUrl, res);
          }
        })
      );
    })()
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        if (cached) return cached;
        return new Response(FALLBACK_OFFLINE_HTML, {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      })
    );
    return;
  }

  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/_next/static/') ||
      STATIC_ASSETS.includes(url.pathname))
  ) {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cached = await caches.match(event.request);
        return cached || Response.error();
      })
    );
  }
});

self.addEventListener('push', function (event) {
  if (!event.data) return;

  try {
    const payload = event.data.json();
    event.waitUntil(
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icon-192x192.png',
        badge: '/icon-192x192.png',
        data: payload.data,
      })
    );
  } catch (err) {
    console.error('Error handling push event', err);
  }
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const url = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(url) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});
