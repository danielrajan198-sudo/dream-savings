/*
 * Dream Savings — one earnings entry as a card. Used by Earnings History (with edit/delete buttons),
 * by Church Offering week details and by Archived Goal details (read-only, no buttons).
 */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;

  /**
   * opts.actions   show edit + delete buttons (active goal's Earnings History only)
   * opts.showDate  show the date as well as the time
   * opts.goalName  show which goal the entry belongs to
   */
  ui.entryHtml = function (e, opts) {
    opts = opts || {};
    var when = opts.showDate ? ui.fmtDate(e.createdAt) + ' · ' + ui.fmtTime(e.createdAt) : ui.fmtTime(e.createdAt);
    return '<li class="entry' + (opts.actions ? '' : ' readonly') + '">' +
      '<div class="entry-main">' +
        '<div class="entry-top"><span class="entry-no">#' + e.seq + '</span><span>' + ui.esc(when) + '</span>' +
          (e.updatedAt ? '<span class="tag">Edited</span>' : '') +
          (opts.goalName ? '<span class="tag tag-goal">' + ui.esc(opts.goalName) + '</span>' : '') + '</div>' +
        '<p class="entry-amount">' + money.formatPaise(e.grossPaise) + '</p>' +
        '<p class="entry-split"><span><i class="dot dot-gold"></i>Offering <b>' + money.formatPaise(e.offeringPaise) + '</b></span>' +
          '<span><i class="dot dot-green"></i>Savings <b>' + money.formatPaise(e.savingsPaise) + '</b></span></p>' +
      '</div>' +
      (opts.actions
        ? '<div class="entry-actions">' +
            '<button type="button" class="icon-btn" data-edit="' + ui.esc(e.id) + '" aria-label="Edit entry ' + e.seq + '">' + ui.icon('edit') + '</button>' +
            '<button type="button" class="icon-btn danger" data-del="' + ui.esc(e.id) + '" aria-label="Delete entry ' + e.seq + '">' + ui.icon('trash') + '</button>' +
          '</div>'
        : '') +
    '</li>';
  };
})();
