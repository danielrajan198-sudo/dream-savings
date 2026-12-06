/* Dream Savings — bootstrap and hash router. */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;

  var viewEl = document.getElementById('view');
  var current = null;

  // Exact routes, plus routes with one parameter (:id) for week and archived-goal details.
  var ROUTES = {
    '/home': { tab: 'home', make: function () { return DS.views.home; } },
    '/history': { tab: 'history', make: function () { return DS.views.history; } },
    '/history/earnings': { tab: 'history', make: function () { return DS.views.earningsHistory; } },
    '/history/offering': { tab: 'history', make: function () { return DS.views.church; } },
    '/history/withdrawals': { tab: 'history', make: function () { return DS.views.withdrawals; } },
    '/history/archive': { tab: 'history', make: function () { return DS.views.archive; } },
    '/settings': { tab: 'settings', make: function () { return DS.views.settings; } }
  };
  var PARAM_ROUTES = [
    { re: /^\/history\/offering\/(\d{4}-\d{2}-\d{2})$/, tab: 'history', make: function (id) { return DS.views.weekDetail(id); } },
    { re: /^\/history\/archive\/([A-Za-z0-9_-]+)$/, tab: 'history', make: function (id) { return DS.views.archiveDetail(id); } }
  ];

  function resolve() {
    var p = location.hash.replace(/^#/, '');
    if (ROUTES[p]) return { tab: ROUTES[p].tab, view: ROUTES[p].make() };
    for (var i = 0; i < PARAM_ROUTES.length; i++) {
      var m = PARAM_ROUTES[i].re.exec(p);
      if (m) return { tab: PARAM_ROUTES[i].tab, view: PARAM_ROUTES[i].make(m[1]) };
    }
    return { tab: ROUTES['/home'].tab, view: ROUTES['/home'].make() };
  }

  function render() {
    var route = resolve();
    document.querySelectorAll('.tab').forEach(function (a) {
      var active = a.getAttribute('data-tab') === route.tab;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    viewEl.innerHTML = '';
    current = route.view(viewEl) || {};
    window.scrollTo(0, 0);
  }

  function showFatal(error) {
    console.error(error);
    document.querySelector('.tabbar').style.display = 'none';
    viewEl.innerHTML =
      '<div class="fatal"><h1>Can’t open your savings</h1>' +
      '<p>This browser could not open its on-device storage, so your records cannot be saved safely. ' +
      'If you are in a private/incognito window, open the app in a normal window and try again.</p>' +
      '<p>' + ui.esc(error && error.message ? error.message : String(error)) + '</p></div>';
  }

  async function boot() {
    try {
      await DS.store.init();
    } catch (error) {
      showFatal(error);
      return;
    }
    DS.store.subscribe(function () { if (current && current.update) current.update(); });
    window.addEventListener('hashchange', render);
    render();
    if (DS.pwa) {
      DS.pwa.onChange(function () { if (current && current.update) current.update(); });
      DS.pwa.init();
    }
    // Ask the browser not to evict our data under storage pressure (best effort, no prompt).
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  boot();
})();
