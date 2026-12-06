/* Dream Savings — shared UI helpers: escaping, icons, date formatting, toast, sheet, confirm dialog. */
(function () {
  'use strict';
  var DS = (window.DS = window.DS || {});
  var ui = (DS.ui = {});

  ui.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chevron: '<path d="M9 5l7 7-7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    edit: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    church: '<path d="M12 3v7M9 6h6M5 21V13l7-3 7 3v8zM10 21v-4h4v4"/>',
    wallet: '<path d="M4 7a2 2 0 0 1 2-2h11v4"/><path d="M4 7v11a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2z"/><path d="M16 14.5h.01"/>',
    archive: '<path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 20h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    coins: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5"/>'
  };
  ui.icon = function (name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  };

  /** plural(1,'entry','entries') -> "1 entry"; plural(3,'entry','entries') -> "3 entries" */
  ui.plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); };

  /** Group an already-sorted list by day. dayOf(item) returns 'YYYY-MM-DD'. Order is preserved. */
  ui.groupByDay = function (items, dayOf) {
    var groups = [], byKey = {};
    items.forEach(function (it) {
      var k = dayOf(it);
      if (!byKey[k]) { byKey[k] = { key: k, items: [] }; groups.push(byKey[k]); }
      byKey[k].items.push(it);
    });
    return groups;
  };

  /* ---- Dates (always shown in the phone's local time) ---- */
  ui.fmtDate = function (iso) {
    return new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  ui.fmtTime = function (iso) {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  };
  ui.fmtDateTime = function (iso) { return ui.fmtDate(iso) + ' · ' + ui.fmtTime(iso); };

  /** Label for a YYYY-MM-DD local date: Today / Yesterday / Sat, 5 Dec 2026. */
  ui.dayLabel = function (localDate) {
    var p = localDate.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    var today = new Date();
    var t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var diffDays = Math.round((t0 - d) / 86400000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };

  /* ---- Toast ---- */
  ui.toast = function (message, kind) {
    var root = document.getElementById('toast-root');
    var t = document.createElement('div');
    t.className = 'toast' + (kind === 'error' ? ' error' : '');
    t.textContent = message;
    root.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 300);
    }, 3000);
  };

  /* ---- Overlays ---- */
  var openCount = 0;
  function lockScroll() { openCount++; document.body.classList.add('no-scroll'); }
  function unlockScroll() { openCount = Math.max(0, openCount - 1); if (!openCount) document.body.classList.remove('no-scroll'); }

  function makeOverlay(className, innerHtml) {
    var root = document.getElementById('overlay-root');
    var wrap = document.createElement('div');
    wrap.className = 'overlay ' + className;
    wrap.innerHTML = innerHtml;
    root.appendChild(wrap);
    lockScroll();
    requestAnimationFrame(function () { requestAnimationFrame(function () { wrap.classList.add('open'); }); });
    var prevFocus = document.activeElement;
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      wrap.classList.remove('open');
      unlockScroll();
      setTimeout(function () { wrap.remove(); }, 300);
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    return { el: wrap, close: close };
  }

  /** Bottom sheet. opts: { title, body (html), onMount(bodyEl, close) } */
  ui.openSheet = function (opts) {
    var o = makeOverlay('',
      '<div class="backdrop" data-close></div>' +
      '<section class="sheet" role="dialog" aria-modal="true" aria-label="' + ui.esc(opts.title) + '">' +
        '<div class="sheet-grip"></div>' +
        '<header class="sheet-head"><h2>' + ui.esc(opts.title) + '</h2>' +
        '<button type="button" class="icon-btn" data-close aria-label="Close">' + ui.icon('close') + '</button></header>' +
        '<div class="sheet-body">' + opts.body + '</div>' +
      '</section>');
    o.el.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) o.close(); });
    if (opts.onMount) opts.onMount(o.el.querySelector('.sheet-body'), o.close);
    return o;
  };

  /** Confirm dialog -> Promise<boolean>. opts: { title, message, confirmText, danger } */
  ui.confirm = function (opts) {
    return new Promise(function (resolve) {
      var settled = false;
      function done(v) { if (!settled) { settled = true; resolve(v); } }
      var o = makeOverlay('center',
        '<div class="backdrop" data-cancel></div>' +
        '<section class="dialog" role="alertdialog" aria-modal="true" aria-label="' + ui.esc(opts.title) + '">' +
          '<h2>' + ui.esc(opts.title) + '</h2><p>' + ui.esc(opts.message) + '</p>' +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn btn-ghost" data-cancel>Cancel</button>' +
            '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-ok>' + ui.esc(opts.confirmText || 'Confirm') + '</button>' +
          '</div>' +
        '</section>');
      o.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-ok]')) { done(true); o.close(); }
        else if (e.target.closest('[data-cancel]')) { done(false); o.close(); }
      });
      // Escape key closes via makeOverlay; treat as cancel.
      var obs = new MutationObserver(function () { if (!document.body.contains(o.el)) { done(false); obs.disconnect(); } });
      obs.observe(document.getElementById('overlay-root'), { childList: true });
    });
  };
})();
