/* Dream Savings — History → Church Offering: overview, weekly cards and weekly detail. */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;
  DS.views = DS.views || {};

  var filter = 'all'; // 'all' | 'pending' | 'paid' — remembered while the app is open

  function weekName(w) { return 'Week ' + w.weekNumber; }
  function weekSub(w) { return w.weekNumber === 0 ? 'Opening days' : ''; }

  function statusPill(w) {
    return w.status === 'paid'
      ? '<span class="status paid">' + ui.icon('check') + 'Paid</span>'
      : '<span class="status pending">Pending</span>';
  }

  function updatedTag(w) {
    return w.changedSincePaid
      ? '<span class="tag">Updated · was ' + money.formatPaise(w.paidOfferingPaise) + '</span>'
      : '';
  }

  /**
   * Change a week's status. Marking Paid asks for confirmation first; setting back to Pending does not
   * (it is harmless and easy to undo).
   */
  async function changeStatus(week, target) {
    try {
      if (target === 'paid') {
        var message = week.changedSincePaid
          ? 'This week is marked paid at ' + money.formatPaise(week.paidOfferingPaise) + ', but its offering is now ' +
            money.formatPaise(week.offeringPaise) + ' because of new earnings. Mark the updated amount as paid?'
          : money.formatPaise(week.offeringPaise) + ' church offering for ' + week.rangeLabel + ' will be marked as paid. You can set it back to pending at any time.';
        var ok = await ui.confirm({
          title: week.changedSincePaid ? 'Mark updated amount as paid?' : 'Mark ' + weekName(week) + ' as paid?',
          message: message,
          confirmText: 'Mark as paid'
        });
        if (!ok) return;
      }
      await DS.store.setWeekStatus(week.key, target);
      ui.toast(weekName(week) + (target === 'paid' ? ' marked as paid' : ' set back to pending'));
    } catch (e) {
      console.error(e);
      ui.toast(e.userMessage || 'Could not update this week', 'error');
    }
  }

  function findWeek(key) {
    return DS.store.getWeeks().filter(function (w) { return w.key === key; })[0];
  }

  /* ---------- Overview ---------- */
  DS.views.church = function (root) {
    root.innerHTML =
      '<div class="screen">' +
        '<div class="screen-head">' +
          '<a class="icon-btn back-btn" href="#/history" aria-label="Back to History">' + ui.icon('back') + '</a>' +
          '<div class="grow"><h1 class="page-title">Church Offering</h1></div>' +
        '</div>' +
        '<section class="offer-total" aria-label="Total church offering">' +
          '<p class="lbl">Total Church Offering</p>' +
          '<p class="offer-total-val" data-total></p>' +
          '<p class="offer-total-sub" data-total-sub></p>' +
        '</section>' +
        '<div class="sum-cards">' +
          '<button type="button" class="sum-card pending" data-filter="pending" aria-pressed="false">' +
            '<span class="sum-label">Pending</span><strong data-pend></strong><span class="sum-sub" data-pend-n></span></button>' +
          '<button type="button" class="sum-card paid" data-filter="paid" aria-pressed="false">' +
            '<span class="sum-label">Paid</span><strong data-paid></strong><span class="sum-sub" data-paid-n></span></button>' +
        '</div>' +
        '<div class="filter-bar" data-filterbar hidden><span data-filter-text></span>' +
          '<button type="button" class="link-btn" data-clear>Show all weeks</button></div>' +
        '<ul class="weeks" data-list></ul>' +
      '</div>';

    var q = function (s) { return root.querySelector(s); };
    var list = q('[data-list]');

    // Listen on this screen's own element (not the shared #view), so handlers never pile up between visits.
    root.firstElementChild.addEventListener('click', function (e) {
      var f = e.target.closest('[data-filter]');
      if (f) {
        var want = f.getAttribute('data-filter');
        filter = filter === want ? 'all' : want; // tapping the selected card again returns to all weeks
        update();
        return;
      }
      if (e.target.closest('[data-clear]')) { filter = 'all'; update(); return; }
      var tgl = e.target.closest('[data-toggle]');
      if (tgl) {
        var w = findWeek(tgl.getAttribute('data-toggle'));
        if (w) changeStatus(w, tgl.getAttribute('data-to'));
      }
    });

    function cardHtml(w) {
      var action;
      if (w.status === 'pending') {
        action = '<button type="button" class="btn btn-small btn-gold" data-toggle="' + w.key + '" data-to="paid">Mark paid</button>';
      } else if (w.changedSincePaid) {
        action = '<button type="button" class="btn btn-small btn-gold" data-toggle="' + w.key + '" data-to="paid">Pay update</button>';
      } else {
        action = '<button type="button" class="btn btn-small btn-ghost" data-toggle="' + w.key + '" data-to="pending">Mark pending</button>';
      }
      return '<li class="week">' +
        '<a class="week-main" href="#/history/offering/' + w.key + '" aria-label="Open ' + weekName(w) + ', ' + ui.esc(w.rangeLabel) + '">' +
          '<div class="week-info"><p class="week-no">' + weekName(w) + (weekSub(w) ? ' <em>· ' + weekSub(w) + '</em>' : '') + '</p>' +
            '<p class="week-range">' + ui.esc(w.rangeLabel) + '</p></div>' +
          '<div class="week-amt"><strong>' + money.formatPaise(w.offeringPaise) + '</strong><span>offering</span></div>' +
          '<span class="card-chev">' + ui.icon('chevron') + '</span>' +
        '</a>' +
        '<div class="week-foot"><div class="week-meta">' + statusPill(w) +
          '<span class="week-count">' + ui.plural(w.count, 'entry', 'entries') + '</span>' + updatedTag(w) + '</div>' + action + '</div>' +
      '</li>';
    }

    function update() {
      var weeks = DS.store.getWeeks();
      var s = DS.store.getChurchSummary();
      q('[data-total]').textContent = money.formatPaise(s.totalPaise);
      q('[data-total-sub]').textContent = s.weekCount === 0
        ? 'No offerings yet'
        : 'Pending + Paid · ' + ui.plural(s.weekCount, 'week');
      q('[data-pend]').textContent = money.formatPaise(s.pendingPaise);
      q('[data-pend-n]').textContent = ui.plural(s.pendingCount, 'week');
      q('[data-paid]').textContent = money.formatPaise(s.paidPaise);
      q('[data-paid-n]').textContent = ui.plural(s.paidCount, 'week');
      root.querySelectorAll('[data-filter]').forEach(function (b) {
        var on = b.getAttribute('data-filter') === filter;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var bar = q('[data-filterbar]');
      bar.hidden = filter === 'all';
      q('[data-filter-text]').textContent = 'Showing ' + filter + ' weeks';

      var shown = weeks.filter(function (w) { return filter === 'all' || w.status === filter; });
      if (!weeks.length) {
        list.innerHTML = '<li class="empty"><div class="empty-ic">' + ui.icon('church') + '</div><h2>No offerings yet</h2>' +
          '<p>Each week with earnings will appear here, ready to be marked as paid.</p></li>';
      } else if (!shown.length) {
        list.innerHTML = '<li class="empty"><h2>No ' + filter + ' weeks</h2><p>' +
          (filter === 'pending' ? 'Every week is paid. Well done!' : 'No week has been marked as paid yet.') + '</p></li>';
      } else {
        list.innerHTML = shown.map(cardHtml).join('');
      }
    }

    update();
    return { update: update };
  };

  /* ---------- Weekly detail ---------- */
  DS.views.weekDetail = function (key) {
    return function (root) {
      root.innerHTML =
        '<div class="screen">' +
          '<div class="screen-head">' +
            '<a class="icon-btn back-btn" href="#/history/offering" aria-label="Back to Church Offering">' + ui.icon('back') + '</a>' +
            '<div class="grow"><h1 class="page-title" data-title></h1><p class="page-sub" data-range></p></div>' +
          '</div>' +
          '<div data-body></div>' +
        '</div>';
      var q = function (s) { return root.querySelector(s); };
      var body = q('[data-body]');

      root.firstElementChild.addEventListener('click', function (e) {
        var b = e.target.closest('[data-set]');
        if (!b) return;
        var w = findWeek(key);
        if (w) changeStatus(w, b.getAttribute('data-set'));
      });

      function update() {
        var w = findWeek(key);
        if (!w) { // every entry of this week was deleted: the week no longer exists
          location.replace('#/history/offering');
          return;
        }
        q('[data-title]').textContent = weekName(w);
        q('[data-range]').textContent = w.rangeLabel + (weekSub(w) ? ' · ' + weekSub(w) : '');

        var activeId = DS.store.state.goal.id;
        var names = {};
        DS.store.state.goals.forEach(function (g) { names[g.id] = g.name; });

        var banner = w.changedSincePaid
          ? '<div class="banner"><p><b>Offering updated.</b> You marked this week paid at ' + money.formatPaise(w.paidOfferingPaise) +
            '. New earnings changed it to ' + money.formatPaise(w.offeringPaise) + ' (' +
            (w.changeDeltaPaise > 0 ? '+' : '−') + money.formatPaise(Math.abs(w.changeDeltaPaise)) + ').</p>' +
            '<button type="button" class="btn btn-small btn-gold" data-set="paid">Mark updated amount as paid</button></div>'
          : '';

        var actions = w.status === 'pending'
          ? '<button type="button" class="btn btn-gold btn-block" data-set="paid">Mark as paid</button>'
          : '<button type="button" class="btn btn-ghost btn-block" data-set="pending">Mark as pending</button>';

        body.innerHTML =
          '<section class="panel status-panel">' +
            '<div class="status-row"><span class="lbl">Payment status</span>' + statusPill(w) + '</div>' +
            (w.status === 'paid'
              ? '<p class="status-note">Paid on ' + ui.esc(ui.fmtDate(w.paidAt)) + ' · amount paid ' + money.formatPaise(w.paidOfferingPaise) + '</p>'
              : '<p class="status-note">Not paid yet.</p>') +
            banner + actions +
          '</section>' +
          '<section class="stats" aria-label="Week totals">' +
            '<div class="stat"><p class="stat-label">Total earnings</p><p class="stat-value">' + money.formatPaise(w.grossPaise) + '</p></div>' +
            '<div class="stat"><p class="stat-label">Offering</p><p class="stat-value gold">' + money.formatPaise(w.offeringPaise) + '</p></div>' +
            '<div class="stat"><p class="stat-label">Entries</p><p class="stat-value">' + w.count + '</p></div>' +
          '</section>' +
          '<p class="eyebrow section-label">Earnings this week</p>' +
          '<ul class="entries">' +
            w.entries.map(function (e) {
              return ui.entryHtml(e, { showDate: true, goalName: e.goalId !== activeId ? names[e.goalId] : '' });
            }).join('') +
          '</ul>';
      }

      update();
      return { update: update };
    };
  };
})();
