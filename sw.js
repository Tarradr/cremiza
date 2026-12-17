/*
  sw.js — الخدمة اللي بتخلي البرنامج يفتح أوفلاين وبيتثبت على الشاشة.

  أول فتحة والنت شغال: بننزّل ملفات الواجهة كلها ونحفظها.
  بعد كده: بنجيب أحدث نسخة من الشبكة الأول، ولو مفيش نت بنفتح من المحفوظ.
  البيانات نفسها مش هنا — دي في المتصفح (localStorage) ومش بتتمسح بتحديث الملفات.

  لو ملف واحد في القايمة ناقص، التثبيت كله بيفشل — عشان كده بنحمّل كل ملف
  لوحده، واللي ميتحملش بيتخطى من غير ما يوقف الباقي.
*/

const CACHE = 'cremiza-v27';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/theme.css',
  './css/style.css',
  './js/api.js',
  './js/lock.js',
  './js/ui.js',
  './js/pwa.js',
  './js/files.js',
  './js/app.js',
  './js/screens/dashboard.js',
  './js/screens/sale.js',
  './js/screens/decide.js',
  './js/screens/quotes.js',
  './js/screens/purchase.js',
  './js/screens/warehouse.js',
  './js/screens/invoices.js',
  './js/screens/returns.js',
  './js/screens/docs.js',
  './js/screens/items.js',
  './js/screens/people.js',
  './js/screens/money.js',
  './js/screens/reports.js',
  './js/screens/analysis.js',
  './js/screens/settings.js',
  './js/screens/files.js',
  './js/screens/reps.js',
  './js/screens/users.js',
  './js/screens/companies.js',
  './js/screens/print.js',
  './assets/favicon.svg',
  './assets/icon-180.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-192-maskable.png',
  './assets/icon-512-maskable.png',
  './assets/logo.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(
        SHELL.map(url => cache.add(url).catch(() => null))
      ))
      .then(() => {
        // مش بنفعّل النسخة الجديدة فورًا: بنسيبها مستنية، والصفحة بتعرض
        // شريط «فيه تحديث جديد» وزرار «حدّث دلوقتي» يفعّلها.
      })
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// زرار «حدّث دلوقتي» في الصفحة بيبعت الرسالة دي، والنسخة الجديدة بتبدأ فورًا
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isImage = /\.(png|jpg|jpeg|webp|svg)$/i.test(url.pathname);

  // الصور: من المحفوظ الأول (مش بتتغير)
  if (isImage) {
    event.respondWith(
      caches.match(request).then(hit => hit || fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }))
    );
    return;
  }

  // صفحات وملفات الواجهة: الشبكة الأول (عشان التحديث يوصل مع بعضه)،
  // ولو مفيش نت بنفتح من المحفوظ.
  // الملفات (js/css) بنطلبها بعنوان فيه رقم النسخة، عشان المتصفح أو
  // جيت هب ميجيبوش نسخة قديمة من الكاش — التحديث لازم يوصل فورًا.
  let target = request;
  if (/\.(js|css)$/i.test(url.pathname)) {
    const fresh = new URL(request.url);
    fresh.searchParams.set('sw', CACHE);
    target = fresh.toString();
  }

  event.respondWith(
    fetch(target, { cache: 'no-store' })
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request)
        .then(hit => hit || (request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
