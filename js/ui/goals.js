/* Dream Savings — new goal sheet (opened from Settings) and History → Archived Goals (list + read-only detail). */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;
  DS.views = DS.views || {};

  /* ---------- New goal: enter → review → confirm ---------- */
  ui.openNewGoalSheet = function () {
    var cur = DS.store.state.goal;
    var t = DS.store.getTotals();

    ui.openSheet({
      title: 'Start a new goal',
      body: '<div data-step></div>',
      onMount: function (root, close) {
        var step = root.querySelector('[data-step]');
        var values = { name: '', amount: '' };

        function showForm() {
          step.innerHTML =
            '<form novalidate>' +
              '<p class="sheet-note">Your current goal, <b>' + ui.esc(cur.name) + '</b>, will be archived with all its records. ' +
                'Savings are not moved to the new goal.</p>' +
              '<label class="field-label" for="g-name">Goal name</label>' +
              '<input class="text-input" id="g-name" type="text" maxlength="' + DS.store.MAX_GOAL_NAME + '" autocomplete="off" placeholder="e.g. New phone" value="' + ui.esc(values.name) + '">' +
              '<label class="field-label" for="g-amt" style="margin-top:14px">Target amount</label>' +
              '<div class="amount-field" id="g-box"><span class="rupee">₹</span>' +
                '<input id="g-amt" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + ui.esc(values.amount) + '"></div>' +
              '<p class="field-error" id="g-err" role="alert"></p>' +
              '<button type="submit" class="btn btn-primary btn-block">Review new goal</button>' +
            '</form>';
          var form = step.querySelector('form');
          var name = step.querySelector('#g-name');
          var amt = step.querySelector('#g-amt');
          var box = step.querySelector('#g-box');
          var err = step.querySelector('#g-err');
          function clear() { err.textContent = ''; box.classList.remove('invalid'); }
          name.addEventListener('input', clear);
          amt.addEventListener('input', function () {
            var c = ui.sanitizeAmount(amt.value);
            if (c !== amt.value) amt.value = c;
            clear();
          });
          form.addEventListener('submit', function (e) {
            e.preventDefault();
            var r = money.parseRupees(amt.value, { maxPaise: money.MAX_GOAL_PAISE, maxMessage: 'Maximum target is ' + money.formatPaise(money.MAX_GOAL_PAISE) + '.' });
            var problem = DS.store.validateGoal(name.value, r.ok ? r.paise : 0);
            if (!r.ok && DS.store.cleanGoalName(name.value) && !problem) problem = r.error;
            if (problem || !r.ok) {
              err.textContent = !DS.store.cleanGoalName(name.value) || /name/i.test(problem || '') ? (problem || 'Enter a name for your goal.') : (r.ok ? problem : r.error);
              if (r.ok === false) box.classList.add('invalid');
              (r.ok ? name : (DS.store.cleanGoalName(name.value) ? amt : name)).focus();
              return;
            }
            values.name = name.value;
            values.amount = amt.value;
            showReview(DS.store.cleanGoalName(name.value), r.paise);
          });
          setTimeout(function () { name.focus(); }, 320);
        }

        function showReview(goalName, paise) {
          step.innerHTML =
            '<p class="sheet-note">Please review before confirming.</p>' +
            '<div class="panel review">' +
              '<p class="eyebrow">New goal</p>' +
              '<div class="kv"><span>Name</span><span>' + ui.esc(goalName) + '</span></div>' +
              '<div class="kv"><span>Target</span><span class="big">' + money.formatPaise(paise) + '</span></div>' +
              '<div class="kv"><span>Starting savings</span><span>₹0</span></div>' +
            '</div>' +
            '<div class="panel review">' +
              '<p class="eyebrow">Will be archived</p>' +
              '<div class="kv"><span>' + ui.esc(cur.name) + '</span><span>' + money.formatPaise(t.availablePaise) + ' saved</span></div>' +
              '<p class="status-note" style="margin-top:6px">' + ui.plural(t.count, 'earnings entry', 'earnings entries') + ' and ' +
                ui.plural(t.withdrawalCount, 'withdrawal') + ' stay safely in Archived Goals. Nothing is deleted.</p>' +
            '</div>' +
            '<p class="field-error" id="g-err" role="alert"></p>' +
            '<div class="dialog-actions">' +
              '<button type="button" class="btn btn-ghost" data-back>Back</button>' +
              '<button type="button" class="btn btn-primary" data-confirm>Start goal</button>' +
            '</div>';
          step.querySelector('[data-back]').addEventListener('click', showForm);
          var btn = step.querySelector('[data-confirm]');
          var err = step.querySelector('#g-err');
          btn.addEventListener('click', async function () {
            btn.disabled = true;
            try {
              await DS.store.startNewGoal(goalName, paise);
              close();
              location.hash = '#/home';
              ui.toast('New goal started: ' + goalName);
            } catch (e) {
              console.error(e);
              btn.disabled = false;
              err.textContent = e.userMessage || 'Could not start the goal. Nothing was changed.';
            }
          });
        }

        showForm();
      }
    });
  };

  /* ---------- Archived Goals list ---------- */
  DS.views.archive = function (root) {
    root.innerHTML =
      '<div class="screen">' +
        '<div class="screen-head">' +
          '<a class="icon-btn back-btn" href="#/history" aria-label="Back to History">' + ui.icon('back') + '</a>' +
          '<div class="grow"><h1 class="page-title">Archived Goals</h1></div>' +
        '</div>' +
        '<ul class="goal-list" data-list></ul>' +
      '</div>';
    var list = root.querySelector('[data-list]');

    function update() {
      var items = DS.store.getArchivedGoals();
      if (!items.length) {
        list.innerHTML = '<li class="panel empty"><div class="empty-ic">' + ui.icon('archive') + '</div><h2>No archived goals</h2>' +
          '<p>When you start a new goal, the previous one is kept here with all its records.</p></li>';
        return;
      }
      list.innerHTML = items.map(function (it) {
        var g = it.goal, s = it.summary;
        return '<li><a class="goal-card" href="#/history/archive/' + ui.esc(g.id) + '">' +
          '<div class="goal-card-top"><h2>' + ui.esc(g.name) + '</h2>' +
            (g.completed ? '<span class="status paid">' + ui.icon('check') + 'Completed</span>' : '<span class="status pending">Not completed</span>') + '</div>' +
          '<p class="week-range">Archived ' + ui.esc(ui.fmtDate(g.archivedAt)) + '</p>' +
          '<div class="goal-grid">' +
            '<div><span>Target</span><b>' + money.formatPaise(g.targetPaise) + '</b></div>' +
            '<div><span>Final savings</span><b>' + money.formatPaise(s.availablePaise) + '</b></div>' +
            '<div><span>Total earned</span><b>' + money.formatPaise(s.grossPaise) + '</b></div>' +
            '<div><span>Withdrawn</span><b>' + money.formatPaise(s.withdrawnPaise) + '</b></div>' +
          '</div></a></li>';
      }).join('');
    }
    update();
    return { update: update };
  };

  /* ---------- Archived goal detail (read-only) ---------- */
  DS.views.archiveDetail = function (id) {
    return function (root) {
      root.innerHTML =
        '<div class="screen">' +
          '<div class="screen-head">' +
            '<a class="icon-btn back-btn" href="#/history/archive" aria-label="Back to Archived Goals">' + ui.icon('back') + '</a>' +
            '<div class="grow"><h1 class="page-title" data-title></h1></div>' +
          '</div>' +
          '<div data-body></div>' +
        '</div>';
      var body = root.querySelector('[data-body]');

      function update() {
        var d = DS.store.getGoalDetail(id);
        if (!d || d.goal.status !== 'archived') { location.replace('#/history/archive'); return; }
        var g = d.goal, s = d.summary;
        root.querySelector('[data-title]').textContent = g.name;
        body.innerHTML =
          '<div class="readonly-note">' + ui.icon('lock') + '<span>Archived on ' + ui.esc(ui.fmtDate(g.archivedAt)) + '. These records are read-only.</span></div>' +
          '<section class="panel">' +
            '<div class="kv"><span>Status</span><span>' + (g.completed ? 'Completed' : 'Not completed') + '</span></div>' +
            '<div class="kv"><span>Started</span><span>' + ui.esc(ui.fmtDate(g.createdAt)) + '</span></div>' +
            '<div class="kv"><span>Original target</span><span>' + money.formatPaise(g.targetPaise) + '</span></div>' +
            '<div class="kv"><span>Progress reached</span><span>' + money.formatBp(money.progressBp(s.savingsPaise, g.targetPaise)) + '%</span></div>' +
            '<div class="kv"><span>Total earnings</span><span>' + money.formatPaise(s.grossPaise) + '</span></div>' +
            '<div class="kv"><span>Church offering</span><span>' + money.formatPaise(s.offeringPaise) + '</span></div>' +
            '<div class="kv"><span>Savings from earnings</span><span>' + money.formatPaise(s.savingsPaise) + '</span></div>' +
            '<div class="kv"><span>Total withdrawn</span><span>' + money.formatPaise(s.withdrawnPaise) + '</span></div>' +
            '<div class="kv"><span>Final available savings</span><span>' + money.formatPaise(s.availablePaise) + '</span></div>' +
          '</section>' +
          '<p class="eyebrow section-label">Earnings (' + d.earnings.length + ')</p>' +
          (d.earnings.length
            ? '<ul class="entries">' + d.earnings.map(function (e) { return ui.entryHtml(e, { showDate: true }); }).join('') + '</ul>'
            : '<p class="page-sub" style="margin:0 4px">No earnings were recorded for this goal.</p>') +
          '<p class="eyebrow section-label">Withdrawals (' + d.withdrawals.length + ')</p>' +
          (d.withdrawals.length
            ? '<ul class="entries">' + d.withdrawals.map(function (w) {
                return '<li class="entry readonly"><div class="entry-main"><div class="entry-top"><span class="entry-no">#' + w.seq + '</span><span>' +
                  ui.esc(ui.fmtDateTime(w.createdAt)) + '</span></div><p class="entry-amount out">−' + money.formatPaise(w.amountPaise) + '</p>' +
                  (w.note ? '<p class="entry-split"><span>' + ui.esc(w.note) + '</span></p>' : '') + '</div></li>';
              }).join('') + '</ul>'
            : '<p class="page-sub" style="margin:0 4px">No withdrawals were made for this goal.</p>');
      }
      update();
      return { update: update };
    };
  };
})();
