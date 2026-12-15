/*
  pwa.js — التثبيت على الشاشة والتحديث.

  حاجتين بس:
  1) زرار «ثبّت التطبيق» اللي بيفتح نافذة التثبيت بتاعة كروم نفسها
     (لو المتصفح مش عارض النافذة، بنقول للمستخدم يعملها من القايمة).
  2) شريط فوق لما ينزل تحديث للنظام، وفيه زرار «حدّث دلوقتي».

  مفيش أي لمسة للبيانات هنا: بيانات الشغل في المتصفح (localStorage)
  ومش بتتمسح لا بتثبيت ولا بتحديث.
*/

window.CremizaPWA = (function () {
  const VERSION = '2026.12.15';
  const BUILD = 'v6';

  let deferredPrompt = null;
  let waitingWorker = null;
  let reloading = false;
  const watchers = [];

  // ---------- التثبيت ----------
  function installed() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    } catch (error) {}
    return window.navigator.standalone === true;
  }

  function canInstall() {
    return !!deferredPrompt;
  }

  function notify() {
    for (const fn of watchers) {
      try { fn(); } catch (error) {}
    }
  }

  function watch(fn) {
    watchers.push(fn);
    return function () {
      const index = watchers.indexOf(fn);
      if (index !== -1) watchers.splice(index, 1);
    };
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });

  async function install() {
    if (installed()) return { ok: false, reason: 'installed' };
    if (!deferredPrompt) return { ok: false, reason: 'unavailable' };
    const event = deferredPrompt;
    deferredPrompt = null;
    let outcome = 'dismissed';
    try {
      event.prompt();
      const choice = await event.userChoice;
      outcome = (choice && choice.outcome) || outcome;
    } catch (error) {
      outcome = 'failed';
    }
    notify();
    return { ok: outcome === 'accepted', reason: outcome };
  }

  // ---------- التحديث ----------
  function banner() {
    return document.getElementById('pwaBanner');
  }

  function showBanner(show) {
    const bar = banner();
    if (bar) bar.hidden = !show;
  }

  function setWaiting(worker) {
    if (!worker) return;
    waitingWorker = worker;
    showBanner(true);
  }

  function applyUpdate() {
    showBanner(false);
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      location.reload();
    }
  }

  async function checkForUpdate() {
    if (!('serviceWorker' in navigator)) return { ok: false, reason: 'nosw' };
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const mine = registrations.find(row => (row.scope || '').indexOf('/cremiza/') !== -1) || registrations[0];
      if (!mine) return { ok: false, reason: 'noreg' };
      await mine.update();
      if (mine.waiting) {
        setWaiting(mine.waiting);
        return { ok: true, waiting: true };
      }
      if (mine.installing) return { ok: true, waiting: false };
      return { ok: true, waiting: false };
    } catch (error) {
      return { ok: false, reason: 'failed' };
    }
  }

  function register() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;

    const hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.register('sw.js').then(registration => {
      if (registration.waiting) setWaiting(registration.waiting);

      registration.addEventListener('updatefound', () => {
        const fresh = registration.installing;
        if (!fresh) return;
        fresh.addEventListener('statechange', () => {
          // نسخة جديدة جاهزة والقديمة لسه شغالة: نعرض شريط التحديث
          if (fresh.state === 'installed' && navigator.serviceWorker.controller) setWaiting(fresh);
        });
      });

      // فحص تحديث كل ساعة من غير ما نزعّج المستخدم
      setInterval(() => { registration.update().catch(() => {}); }, 60 * 60 * 1000);
    }).catch(() => {});

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // مش بنعمل ريفريش أول مرة بتركب الخدمة — بس لما يكون فيه تحديث فعلاً
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
  }

  // ---------- التشغيل ----------
  register();

  document.addEventListener('DOMContentLoaded', () => {
    const bar = banner();
    if (!bar) return;
    const update = bar.querySelector('#pwaUpdate');
    const close = bar.querySelector('#pwaClose');
    if (update) update.addEventListener('click', applyUpdate);
    if (close) close.addEventListener('click', () => showBanner(false));
  });

  return {
    version: VERSION,
    build: BUILD,
    installed: installed,
    canInstall: canInstall,
    install: install,
    watch: watch,
    applyUpdate: applyUpdate,
    checkForUpdate: checkForUpdate,
  };
})();
