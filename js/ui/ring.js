/*
 * Dream Savings — circular progress ring.
 * The ring arc animates through a CSS transition; the percentage text counts up/down in step.
 * The ring is capped at 100% — the real balance is shown separately by the Home screen.
 */
(function () {
  'use strict';
  var DS = window.DS;
  var money = DS.money;

  var RADIUS = 52;
  var CIRC = 2 * Math.PI * RADIUS;
  var DURATION = 1100;

  function html() {
    return (
      '<div class="ring" role="img" aria-label="Savings progress">' +
        '<svg viewBox="0 0 120 120" aria-hidden="true">' +
          '<circle class="ring-track" cx="60" cy="60" r="' + RADIUS + '"/>' +
          '<circle class="ring-bar" cx="60" cy="60" r="' + RADIUS + '" stroke-dasharray="' + CIRC.toFixed(3) + '" stroke-dashoffset="' + CIRC.toFixed(3) + '"/>' +
        '</svg>' +
        '<div class="ring-center">' +
          '<div class="ring-pct"><span data-pct>0.00</span><small>%</small></div>' +
          '<p class="ring-caption">of goal saved</p>' +
        '</div>' +
      '</div>'
    );
  }

  /** Attach to a rendered ring element. Returns { set(bp) } where bp is 0–10000. */
  function attach(root) {
    var ringEl = root.querySelector('.ring');
    var bar = root.querySelector('.ring-bar');
    var label = root.querySelector('[data-pct]');
    var shown = 0;
    var raf = 0;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function paintText(bp) { label.textContent = money.formatBp(bp); }

    function set(bp) {
      bp = Math.max(0, Math.min(10000, bp));
      bar.style.strokeDashoffset = (CIRC * (1 - bp / 10000)).toFixed(3);
      ringEl.setAttribute('aria-label', 'Savings progress: ' + money.formatBp(bp) + ' percent of goal');
      cancelAnimationFrame(raf);
      if (reduce || bp === shown) { shown = bp; paintText(bp); return; }
      var from = shown, to = bp, start = null;
      function frame(ts) {
        if (start === null) start = ts;
        var t = Math.min(1, (ts - start) / DURATION);
        var eased = 1 - Math.pow(1 - t, 3);
        shown = Math.round(from + (to - from) * eased);
        paintText(shown);
        if (t < 1) raf = requestAnimationFrame(frame);
        else { shown = to; paintText(to); }
      }
      raf = requestAnimationFrame(frame);
    }
    return { set: set };
  }

  DS.ring = { html: html, attach: attach };
})();
