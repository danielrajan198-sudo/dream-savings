/*
 * Dream Savings — installability, offline readiness and safe updates (browser side).
 * Registers the service worker, tells the person when an update is ready (they choose when to apply it),
 * and shows a friendly note when the connection drops. Never touches financial data.
 */
(function () {
  'use strict';
  var DS = (window.DS = window.DS || {});

  var state = { supported: 'serviceWorker' in navigator, offlineReady: false, updateReady: false };
  var listeners = [];
  var registration = null;
  var applying = false;       // true only after the person taps "Update"
  var wasOffline = false;
  var lastCheck = 0;
  var banner = null;

  function changed() { listeners.forEach(function (fn) { try { fn(state); } catch (e) { console.error(e); } }); }

  function toast(msg) { if (DS.ui && DS.ui.toast) DS.ui.toast(msg); }

  function showBanner() {
    if (banner) return;
    banner = document.createElement('div');
    banner.className = 'update-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML =
      '<span>A new version of Dream Savings is ready.</span>' +
      '<button type="button" class="ub-go">Update</button>' +
      '<button type="button" class="ub-later" aria-label="Not now">Later</button>';
    banner.querySelector('.ub-go').addEventListener('click', applyUpdate);
    banner.querySelector('.ub-later').addEventListener('click', function () { banner.remove(); banner = null; });
    document.body.appendChild(banner);
  }

  function applyUpdate() {
    if (!registration || !registration.waiting) { location.reload(); return; }
    applying = true;
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  }

  function watch(reg) {
    function check() {
      if (reg.waiting && navigator.serviceWorker.controller) { state.updateReady = true; showBanner(); changed(); }
    }
    check();
    reg.addEventListener('updatefound', function () {
      var w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', function () { if (w.state === 'installed') check(); });
    });
  }

  function refreshOfflineReady() {
    if (!window.caches) return;
    navigator.serviceWorker.ready.then(function () { return caches.keys(); }).then(function (keys) {
      state.offlineReady = keys.some(function (k) { return k.indexOf('dream-savings-app-') === 0; });
      changed();
    }).catch(function () {});
  }

  function checkForUpdate() {
    if (!registration || Date.now() - lastCheck < 5 * 60 * 1000) return; // at most every 5 minutes
    lastCheck = Date.now();
    registration.update().catch(function () {}); // offline or blocked: ignore quietly
  }

  function init() {
    window.addEventListener('offline', function () {
      wasOffline = true;
      toast('You are offline. Dream Savings keeps working and your data stays on this phone.');
    });
    window.addEventListener('online', function () {
      if (wasOffline) { wasOffline = false; toast('Back online.'); }
      checkForUpdate();
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkForUpdate(); });

    if (!state.supported) return;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (applying) location.reload();   // reload only when the person asked for the update
      else refreshOfflineReady();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      registration = reg;
      lastCheck = Date.now();
      watch(reg);
      refreshOfflineReady();
    }).catch(function (err) { console.warn('Offline support could not start:', err); });
  }

  DS.pwa = {
    state: state,
    init: init,
    onChange: function (fn) { listeners.push(fn); }
  };
})();
