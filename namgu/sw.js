/* 모두의 카세트 — 대구 남구약사회 회원용 서비스 워커
   같은 주소(same-origin)의 GET 요청만 다루고, 네트워크를 먼저 시도한 뒤
   실패하면 캐시에 저장해 둔 파일로 보여 줍니다. */
const CACHE_NAME = 'namgu-cassette-v12';
const PRECACHE = [
  './',
  './index.html',
  './css/styles.css',
  './js/seed.js',
  './js/config.js',
  './js/db-adapter.js',
  './js/app.js',
  '../data/drug_names.json',
  '../data/drug_meta.json',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/jvm-cassette.png',
  './icons/upharm-cassette.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
