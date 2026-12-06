/* Dream Savings — History index, Earnings History detail, and placeholder detail screens. */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;
  DS.views = DS.views || {};

  /* ---------- History index: four cards ---------- */
  DS.views.history = function (root) {
    var cards = [
      { href: '#/history/earnings', icon: 'list', title: 'Earnings History', key: 'earn' },
      { href: '#/history/offering', icon: 'church', title: 'Church Offering', key: 'church', gold: true },
      { href: '#/history/withdrawals', icon: 'wallet', title: 'Withdrawal History', key: 'wd' },
      { href: '#/history/archive', icon: 'archive', title: 'Archived Goals', key: 'arch', gold: true }
    ];
    root.innerHTML =
      '<div class="screen">' +
        '<div class="screen-head"><div><h1 class="page-title">History</h1><p class="page-sub">Everything you have recorded</p></div></div>' +
        '<div class="card-list">' +
        cards.map(function (c) {
          return '<a class="card-link" href="' + c.href + '">' +
            '<span class="card-ic' + (c.gold ? ' gold' : '') + '">' + ui.icon(c.icon) + '</span>' +
            '<span class="card-body"><p class="card-title">' + c.title + '</p><p class="card-sub" data-sub="' + c.key + '"></p></span>' +
            '<span class="card-chev">' + ui.icon('chevron') + '</span>' +
          '</a>';
        }).join('') +
        '</div>' +
      '</div>';

    function update() {
      var t = DS.store.getTotals();
      var cs = DS.store.getChurchSummary();
      var sub = function (k, v) { root.querySelector('[data-sub="' + k + '"]').textContent = v; };
      sub('earn', t.count === 0 ? 'No entries yet' : ui.plural(t.count, 'entry', 'entries') + ' · ' + money.formatPaise(t.grossPaise) + ' earned');
      sub('church', cs.weekCount === 0 ? 'No offerings yet' : money.formatPaise(cs.pendingPaise) + ' pending · ' + money.formatPaise(cs.paidPaise) + ' paid');
      sub('wd', t.withdrawalCount === 0 ? 'No withdrawals yet' : ui.plural(t.withdrawalCount, 'withdrawal') + ' · ' + money.formatPaise(t.withdrawnPaise));
      var n = DS.store.getArchivedGoals().length;
      sub('arch', n === 0 ? 'No archived goals yet' : ui.plural(n, 'archived goal'));
    }
    update();
    return { update: update };
  };

  /* ---------- Earnings History detail ---------- */
  DS.views.earningsHistory = function (root) {
    root.innerHTML =
      '<div class="screen">' +
        '<div class="screen-head">' +
          '<a class="icon-btn back-btn" href="#/history" aria-label="Back to History">' + ui.icon('back') + '</a>' +
          '<div class="grow"><h1 class="page-title">Earnings</h1></div>' +
          '<button type="button" class="btn btn-gold btn-small" data-add>' + ui.icon('plus') + 'Add</button>' +
        '</div>' +
        '<div data-body></div>' +
      '</div>';

    var body = root.querySelector('[data-body]');
    root.querySelector('[data-add]').addEventListener('click', function () { ui.openEarningsSheet(); });

    body.addEventListener('click', async function (e) {
      var editBtn = e.target.closest('[data-edit]');
      var delBtn = e.target.closest('[data-del]');
      var id = (editBtn || delBtn) && (editBtn || delBtn).getAttribute(editBtn ? 'data-edit' : 'data-del');
      if (!id) return;
      var entry = DS.store.state.earnings.filter(function (x) { return x.id === id; })[0];
      if (!entry) return;
      if (editBtn) {
        ui.openEarningsSheet(entry);
      } else {
        var ok = await ui.confirm({
          title: 'Delete entry #' + entry.seq + '?',
          message: money.formatPaise(entry.grossPaise) + ' recorded on ' + ui.fmtDateTime(entry.createdAt) + '. Your savings and that week’s church offering will be recalculated.',
          confirmText: 'Delete',
          danger: true
        });
        if (!ok) return;
        try {
          await DS.store.deleteEarning(id);
          ui.toast('Entry #' + entry.seq + ' deleted');
        } catch (err) {
          console.error(err);
          ui.toast(err.userMessage || 'Could not delete the entry', 'error');
        }
      }
    });

    function entryHtml(e) { return ui.entryHtml(e, { actions: true }); }

    function update() {
      var list = DS.store.state.earnings;
      var t = DS.store.getTotals();
      if (!list.length) {
        body.innerHTML =
          '<div class="empty"><div class="empty-ic">' + ui.icon('coins') + '</div>' +
          '<h2>No earnings yet</h2><p>Add your first entry and it will appear here.</p>' +
          '<button type="button" class="btn btn-gold" data-add-empty>' + ui.icon('plus') + 'Add Earnings</button></div>';
        body.querySelector('[data-add-empty]').addEventListener('click', function () { ui.openEarningsSheet(); });
        return;
      }

      // Group by the local day the entry was recorded (list is already newest-first).
      var groups = [];
      var byDay = {};
      list.forEach(function (e) {
        var key = e.localDate || e.createdAt.slice(0, 10);
        if (!byDay[key]) { byDay[key] = { key: key, items: [], gross: 0 }; groups.push(byDay[key]); }
        byDay[key].items.push(e);
        byDay[key].gross += e.grossPaise;
      });

      body.innerHTML =
        '<div class="summary-bar">' +
          '<div class="stat"><p class="stat-label">Entries</p><p class="stat-value">' + t.count + '</p></div>' +
          '<div class="stat"><p class="stat-label">Total earned</p><p class="stat-value">' + money.formatPaise(t.grossPaise) + '</p></div>' +
        '</div>' +
        groups.map(function (g) {
          return '<div class="day-head"><h3>' + ui.esc(ui.dayLabel(g.key)) + '</h3><span>' +
            ui.plural(g.items.length, 'entry', 'entries') + ' · ' + money.formatPaise(g.gross) + '</span></div>' +
            '<ul class="entries">' + g.items.map(entryHtml).join('') + '</ul>';
        }).join('');
    }

    update();
    return { update: update };
  };
})();
