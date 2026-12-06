/* Dream Savings — Home dashboard view. */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;
  DS.views = DS.views || {};

  function motto(t) {
    if (t.count === 0) return 'Your first entry starts the journey. Add what you earned today.';
    if (t.progressBp >= 10000) return 'Goal reached! Time to make some music.';
    if (t.progressBp < 2500) return 'Great start — every entry brings the keyboard closer.';
    if (t.progressBp < 5000) return 'A quarter of the way there. Keep the rhythm going.';
    if (t.progressBp < 7500) return 'Past the halfway mark. The keys are within sight.';
    return 'Nearly there — the final stretch is the sweetest.';
  }

  DS.views.home = function (root) {
    root.innerHTML =
      '<div class="screen">' +
        '<div class="brand"><i class="brand-dot"></i><span>Dream Savings</span></div>' +
        '<section class="hero" aria-label="Savings goal">' +
          '<div class="hero-top">' +
            '<div><p class="eyebrow-light">Saving for</p><h1 class="hero-goal" data-goal></h1></div>' +
            '<span class="pill" data-target></span>' +
          '</div>' +
          DS.ring.html() +
          '<div class="hero-figures">' +
            '<div><p class="lbl-light">Available savings</p><p class="fig" data-avail></p></div>' +
            '<div class="sep"></div>' +
            '<div><p class="lbl-light">Remaining</p><p class="fig gold" data-remain></p></div>' +
          '</div>' +
          '<p class="hero-note" data-note hidden></p>' +
        '</section>' +
        '<div class="add-wrap"><button type="button" class="btn btn-gold btn-block" data-add>' + ui.icon('plus') + 'Add Earnings</button>' +
          '<button type="button" class="btn btn-ghost btn-block withdraw-btn" data-withdraw>' + ui.icon('wallet') + 'Withdraw</button></div>' +
        '<section class="stats" aria-label="Totals">' +
          '<div class="stat"><p class="stat-label">Total earned</p><p class="stat-value" data-gross></p></div>' +
          '<div class="stat"><p class="stat-label">Offering</p><p class="stat-value gold" data-offering></p></div>' +
          '<div class="stat"><p class="stat-label">Entries</p><p class="stat-value" data-count></p></div>' +
        '</section>' +
        '<a class="mini-row" href="#/history/offering" aria-label="Open Church Offering">' +
          '<div><span>Offering pending</span><b data-pend></b></div><div><span>Offering paid</span><b data-paid></b></div>' +
          '<div><span>Withdrawn</span><b data-wd></b></div></a>' +
        '<p class="motto" data-motto></p>' +
      '</div>';

    var q = function (sel) { return root.querySelector(sel); };
    var ring = DS.ring.attach(root);

    q('[data-add]').addEventListener('click', function () { ui.openEarningsSheet(); });
    q('[data-withdraw]').addEventListener('click', function () { ui.openWithdrawSheet(); });

    function update() {
      var goal = DS.store.state.goal;
      if (!goal) return;
      var t = DS.store.getTotals();
      q('[data-goal]').textContent = goal.name;
      q('[data-target]').textContent = 'Target ' + money.formatPaise(goal.targetPaise);
      q('[data-avail]').textContent = money.formatPaise(t.availableSavingsPaise);
      q('[data-remain]').textContent = money.formatPaise(t.remainingPaise);
      q('[data-gross]').textContent = money.formatPaise(t.grossPaise);
      q('[data-offering]').textContent = money.formatPaise(t.offeringPaise);
      q('[data-count]').textContent = String(t.count);
      q('[data-motto]').textContent = motto(t);
      var cs = DS.store.getChurchSummary();
      q('[data-pend]').textContent = money.formatPaise(cs.pendingPaise);
      q('[data-paid]').textContent = money.formatPaise(cs.paidPaise);
      q('[data-wd]').textContent = money.formatPaise(t.withdrawnPaise);

      var note = q('[data-note]');
      if (t.progressBp >= 10000) {
        note.hidden = false;
        note.textContent = t.overTargetPaise > 0
          ? 'Goal reached — ' + money.formatPaise(t.overTargetPaise) + ' above your target!'
          : 'Goal reached!';
      } else {
        note.hidden = true;
      }
      ring.set(t.progressBp);
    }

    update();
    return { update: update };
  };
})();
