/* Service Worker لمنصة نابغ التعليمية — تشغيل فوري أوفلاين بدون أخطاء Redirect */
const CACHE_NAME = 'nabigh-g6-pwa-v13-20261220-232447';
const SHELL_URL = new URL('./', self.location.href).href;
const EXTRA_ASSETS = ['./manifest.json', './icon.svg'];

async function toCleanResponse_(res) {
  if (!res) return null;
  if (!res.redirected) return res;
  const body = await res.blob();
  const headers = new Headers(res.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(body, {
    status: res.status || 200,
    statusText: res.statusText || 'OK',
    headers: headers
  });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const shellRes = await fetch(SHELL_URL, { cache: 'reload' });
      if (shellRes && shellRes.ok) {
        await cache.put(SHELL_URL, await toCleanResponse_(shellRes));
      }
    } catch (e) {}
    for (const asset of EXTRA_ASSETS) {
      try {
        const r = await fetch(asset, { cache: 'reload' });
        if (r && r.ok) await cache.put(asset, await toCleanResponse_(r));
      } catch (e) {}
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k.startsWith('nabigh-g6-pwa-') && k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

function fetchWithTimeout_(req, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then(res => { clearTimeout(t); resolve(res); }, err => { clearTimeout(t); reject(err); });
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.headers.has('range') || /\.mp3(\?|$)/i.test(url.pathname)) return;
  if (url.hostname.includes('script.google.com') || url.hostname.includes('script.googleusercontent.com')) return;
  if (url.pathname.endsWith('.apk') || url.pathname.indexOf('/download') !== -1) return;

  // 0) الفهرس الحي m.json على CDN: الشبكة مباشرة بدون أي cache.put
  const isCdnManifest =
    (url.hostname === 'raw.githubusercontent.com' && url.pathname === '/Mhasson49/nabigh-g6-media/main/m.json') ||
    (url.hostname === 'cdn.jsdelivr.net' && url.pathname === '/gh/Mhasson49/nabigh-g6-media@main/m.json');
  if (isCdnManifest) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => new Response('', { status: 504 })));
    return;
  }

  // 1) تنقّل الصفحة الرئيسية: الشبكة أولاً (2.5 ثانية) ثم الكاش النظيف غير المُعاد توجيهه
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html')) {
    event.respondWith((async () => {
      try {
        const netRes = await fetchWithTimeout_(new Request(SHELL_URL, { cache: 'no-store' }), 2500);
        if (netRes && netRes.ok) {
          const clean = await toCleanResponse_(netRes);
          const cache = await caches.open(CACHE_NAME);
          await cache.put(SHELL_URL, clean.clone());
          return clean;
        }
      } catch (e) {}
      const cached = await caches.match(SHELL_URL, { ignoreSearch: true });
      if (cached) return await toCleanResponse_(cached);
      return new Response(
        '<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="UTF-8"><body style="font-family:sans-serif;text-align:center;padding:40px;"><h2>📴 لا يوجد اتصال بالإنترنت</h2><p>افتح المنصة مرة واحدة بالإنترنت لحفظ الواجهة ثم ستعمل معك بدون نت تلقائياً.</p></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    })());
    return;
  }

  // 2) ملفات النصوص والتزامن الثابتة الموسومة على jsDelivr فقط: الكاش أولاً بشرط status === 200
  const isJsDelivrStaticJson =
    url.hostname === 'cdn.jsdelivr.net' &&
    url.pathname.indexOf('@main/') === -1 &&
    /^\/gh\/Mhasson49\/nabigh-g6-media@[^/]+\/(?:l|c)\/[^/]+\.json$/i.test(url.pathname);
  if (isJsDelivrStaticJson) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.status === 200) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(req, netRes.clone());
        }
        return netRes;
      } catch (e) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // 3) الخطوط والملفات الثابتة: الكاش أولاً (مع منع تخزين 206 Partial Content)
  const isFont = url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com');
  if (url.origin === self.location.origin || isFont) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.status !== 206 && (netRes.status === 200 || netRes.type === 'opaque')) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(req, netRes.clone());
        }
        return netRes;
      } catch (e) {
        return new Response('', { status: 504 });
      }
    })());
  }
});