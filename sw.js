/*
  sw.js — الخدمة اللي بتخلي البرنامج يفتح أوفلاين.

  أول فتحة والنت شغال: بننزّل ملفات الواجهة كلها ونحفظها.
  بعد كده: بنحاول نجيب أحدث نسخة من الشبكة، ولو مفيش نت بنفتح من المحفوظ.
  البيانات نفسها مش هنا — دي في المتصفح (localStorage) ومش بتتمسح بتحديث الملفات.
*/

const CACHE = 'cremiza-v5';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/theme.css',
  './css/style.css',
  './js/api.js',
  './js/ui.js',
  './js/lock.js',
  './js/app.js',
  './js/screens/dashboard.js',
  './js/screens/sale.js',
  './js/screens/purchase.js',
  './js/screens/warehouse.js',
  './js/screens/invoices.js',
  './js/screens/returns.js',
  './js/screens/docs.js',
  './js/screens/items.js',
  './js/screens/people.js',
  './js/screens/money.js',
  './js/screens/reports.js',
  './js/screens/settings.js',
  './js/screens/reps.js',
  './js/screens/users.js',
  './js/screens/companies.js',
  './js/screens/print.js',
  './assets/favicon.svg',
  './assets/icon-180.png',
  './assets/icon-512.png',
  './assets/logo.svg',
  './assets/logo.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  event.respondWith(
    fetch(request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
        return response;
      })
      .catch(() => caches.match(request).then(hit => hit || caches.match('./index.html')))
  );
});
