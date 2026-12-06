/* Dream Savings — withdrawals: the Withdraw sheet (with review step) and History → Withdrawal History. */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;
  DS.views = DS.views || {};

  /* ---------- Withdraw sheet: enter amount → review → confirm ---------- */
  ui.openWithdrawSheet = function () {
    var available = DS.store.getTotals().availablePaise;

    ui.openSheet({
      title: 'Withdraw savings',
      body: '<div data-step></div>',
      onMount: function (root, close) {
        var step = root.querySelector('[data-step]');
        var values = { amount: '', note: '' };

        function showForm() {
          if (available <= 0) {
            step.innerHTML =
              '<div class="empty" style="padding:12px 0 4px"><div class="empty-ic">' + ui.icon('wallet') + '</div>' +
              '<h2>Nothing to withdraw yet</h2><p>Your available savings are ₹0. Add earnings first, then you can withdraw from them.</p>' +
              '<button type="button" class="btn btn-ghost btn-block" data-close-sheet>Close</button></div>';
            step.querySelector('[data-close-sheet]').addEventListener('click', close);
            return;
          }
          step.innerHTML =
            '<form novalidate>' +
              '<p class="sheet-note">Available savings <strong>' + money.formatPaise(available) + '</strong></p>' +
              '<label class="field-label" for="wd-amt">Amount to withdraw</label>' +
              '<div class="amount-field" id="wd-box"><span class="rupee">₹</span>' +
                '<input id="wd-amt" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="0" value="' + ui.esc(values.amount) + '"></div>' +
              '<div class="chips"><button type="button" class="chip" data-all>Withdraw all</button></div>' +
              '<label class="field-label" for="wd-note">Note (optional)</label>' +
              '<input class="text-input" id="wd-note" type="text" maxlength="' + DS.store.MAX_NOTE + '" autocomplete="off" ' +
                'placeholder="What is it for?" value="' + ui.esc(values.note) + '">' +
              '<p class="field-error" id="wd-err" role="alert"></p>' +
              '<button type="submit" class="btn btn-primary btn-block">Review withdrawal</button>' +
            '</form>';

          var form = step.querySelector('form');
          var input = step.querySelector('#wd-amt');
          var note = step.querySelector('#wd-note');
          var box = step.querySelector('#wd-box');
          var err = step.querySelector('#wd-err');
          function clearError() { err.textContent = ''; box.classList.remove('invalid'); }

          input.addEventListener('input', function () {
            var clean = ui.sanitizeAmount(input.value);
            if (clean !== input.value) input.value = clean;
            clearError();
          });
          step.querySelector('[data-all]').addEventListener('click', function () {
            input.value = money.toInputValue(available);
            clearError();
          });
          form.addEventListener('submit', function (e) {
            e.preventDefault();
            var r = money.parseRupees(input.value, {
              maxPaise: available,
              maxMessage: 'You only have ' + money.formatPaise(available) + ' available.'
            });
            if (!r.ok) {
              err.textContent = r.error;
              box.classList.add('invalid');
              input.focus();
              return;
            }
            values.amount = input.value;
            values.note = note.value;
            showReview(r.paise);
          });
          setTimeout(function () { input.focus(); }, 320);
        }

        function showReview(paise) {
          var noteText = DS.store.state && values.note.replace(/\s+/g, ' ').trim();
          step.innerHTML =
            '<p class="sheet-note">Please check the details before confirming.</p>' +
            '<div class="panel review">' +
              '<div class="kv"><span>Withdraw</span><span class="big">' + money.formatPaise(paise) + '</span></div>' +
              '<div class="kv"><span>Available now</span><span>' + money.formatPaise(available) + '</span></div>' +
              '<div class="kv"><span>Available after</span><span>' + money.formatPaise(available - paise) + '</span></div>' +
              (noteText ? '<div class="kv"><span>Note</span><span>' + ui.esc(noteText) + '</span></div>' : '') +
            '</div>' +
            '<p class="sheet-note" style="margin-top:12px">Your earnings and church offering are not changed by a withdrawal.</p>' +
            '<p class="field-error" id="wd-err" role="alert"></p>' +
            '<div class="dialog-actions">' +
              '<button type="button" class="btn btn-ghost" data-back>Back</button>' +
              '<button type="button" class="btn btn-primary" data-confirm>Confirm</button>' +
            '</div>';
          step.querySelector('[data-back]').addEventListener('click', showForm);
          var confirmBtn = step.querySelector('[data-confirm]');
          var err = step.querySelector('#wd-err');
          confirmBtn.addEventListener('click', async function () {
            confirmBtn.disabled = true;
            try {
              await DS.store.addWithdrawal(paise, values.note);
              close();
              ui.toast(money.formatPaise(paise) + ' withdrawn · ' + money.formatPaise(available - paise) + ' left');
            } catch (e) {
              console.error(e);
              confirmBtn.disabled = false;
              err.textContent = e.userMessage || 'Could not save the withdrawal. Please try again.';
            }
          });
        }

        showForm();
      }
    });
  };

  /* ---------- History → Withdrawal History ---------- */
  DS.views.withdrawals = function (root) {
    root.innerHTML =
      '<div class="screen">' +
        '<div class="screen-head">' +
          '<a class="icon-btn back-btn" href="#/history" aria-label="Back to History">' + ui.icon('back') + '</a>' +
          '<div class="grow"><h1 class="page-title">Withdrawals</h1></div>' +
          '<button type="button" class="btn btn-gold btn-small" data-withdraw>' + ui.icon('wallet') + 'Withdraw</button>' +
        '</div>' +
        '<div data-body></div>' +
      '</div>';
    var body = root.querySelector('[data-body]');
    root.querySelector('[data-withdraw]').addEventListener('click', function () { ui.openWithdrawSheet(); });

    function rowHtml(w) {
      return '<li class="entry readonly"><div class="entry-main">' +
        '<div class="entry-top"><span class="entry-no">#' + w.seq + '</span><span>' + ui.esc(ui.fmtTime(w.createdAt)) + '</span></div>' +
        '<p class="entry-amount out">−' + money.formatPaise(w.amountPaise) + '</p>' +
        (w.note ? '<p class="entry-split"><span>' + ui.esc(w.note) + '</span></p>' : '') +
      '</div></li>';
    }

    function update() {
      var t = DS.store.getTotals();
      var list = DS.store.state.withdrawals;
      var head =
        '<div class="summary-bar">' +
          '<div class="stat"><p class="stat-label">Available now</p><p class="stat-value">' + money.formatPaise(t.availablePaise) + '</p></div>' +
          '<div class="stat"><p class="stat-label">Total withdrawn</p><p class="stat-value gold">' + money.formatPaise(t.withdrawnPaise) + '</p></div>' +
        '</div>' +
        '<p class="page-sub" style="margin:8px 4px 0">For your current goal, ' + ui.esc(DS.store.state.goal.name) + '. Withdrawals from earlier goals are in Archived Goals.</p>';
      if (!list.length) {
        body.innerHTML = head +
          '<div class="empty"><div class="empty-ic">' + ui.icon('wallet') + '</div><h2>No withdrawals yet</h2>' +
          '<p>When you take money out of your savings, it will be listed here.</p></div>';
        return;
      }
      var groups = ui.groupByDay(list, function (w) { return w.localDate; });
      body.innerHTML = head + groups.map(function (g) {
        var sum = g.items.reduce(function (a, w) { return a + w.amountPaise; }, 0);
        return '<div class="day-head"><h3>' + ui.esc(ui.dayLabel(g.key)) + '</h3><span>' +
          ui.plural(g.items.length, 'withdrawal') + ' · ' + money.formatPaise(sum) + '</span></div>' +
          '<ul class="entries">' + g.items.map(rowHtml).join('') + '</ul>';
      }).join('');
    }

    update();
    return { update: update };
  };
})();
