/*
 * Dream Savings — Add / Edit earnings sheet.
 * Only the amount is typed. Date and time are recorded automatically by the store.
 * Pass an existing entry to edit it (its original date/time stay unchanged).
 */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;

  var QUICK = [200, 300, 500, 1000];

  /** Keep only digits and a single dot, with at most 2 decimals. */
  function sanitize(raw) {
    var s = raw.replace(/[^\d.]/g, '');
    var firstDot = s.indexOf('.');
    if (firstDot !== -1) {
      s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
      s = s.slice(0, firstDot + 3);
    }
    return s.slice(0, 12);
  }

  ui.sanitizeAmount = sanitize; // shared with the withdrawal and goal forms

  ui.openEarningsSheet = function (entry) {
    var editing = !!entry;
    var chips = editing ? '' :
      '<div class="chips" role="group" aria-label="Quick amounts">' +
      QUICK.map(function (v) {
        return '<button type="button" class="chip" data-amt="' + v + '">' + money.formatPaise(v * 100) + '</button>';
      }).join('') + '</div>';

    var body =
      '<form id="earn-form" novalidate>' +
        (editing ? '<p class="sheet-note">Recorded ' + ui.esc(ui.fmtDateTime(entry.createdAt)) + '. The date and time stay the same.</p>' : '') +
        '<label class="field-label" for="amt">Amount earned</label>' +
        '<div class="amount-field" id="amt-box"><span class="rupee">₹</span>' +
          '<input id="amt" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="0" aria-describedby="err" ' +
            (editing ? 'value="' + ui.esc(money.toInputValue(entry.grossPaise)) + '"' : '') + '>' +
        '</div>' +
        chips +
        '<div class="split" aria-live="polite">' +
          '<div class="split-row"><span><i class="dot dot-gold"></i>Church offering<em>10%</em></span><strong id="p-off">₹0</strong></div>' +
          '<div class="split-row"><span><i class="dot dot-green"></i>Keyboard savings<em>90%</em></span><strong id="p-sav">₹0</strong></div>' +
        '</div>' +
        '<p class="field-error" id="err" role="alert"></p>' +
        '<button type="submit" class="btn btn-primary btn-block" id="save">' + (editing ? 'Save changes' : 'Save earnings') + '</button>' +
      '</form>';

    ui.openSheet({
      title: editing ? 'Edit entry #' + entry.seq : 'Add earnings',
      body: body,
      onMount: function (root, close) {
        var form = root.querySelector('#earn-form');
        var input = root.querySelector('#amt');
        var box = root.querySelector('#amt-box');
        var err = root.querySelector('#err');
        var pOff = root.querySelector('#p-off');
        var pSav = root.querySelector('#p-sav');
        var saveBtn = root.querySelector('#save');

        function preview() {
          var r = money.parseRupees(input.value);
          if (r.ok) {
            var s = money.splitEarnings(r.paise);
            pOff.textContent = money.formatPaise(s.offeringPaise);
            pSav.textContent = money.formatPaise(s.savingsPaise);
          } else {
            pOff.textContent = '₹0';
            pSav.textContent = '₹0';
          }
        }
        function clearError() { err.textContent = ''; box.classList.remove('invalid'); }

        input.addEventListener('input', function () {
          var clean = sanitize(input.value);
          if (clean !== input.value) input.value = clean;
          clearError();
          preview();
        });

        root.addEventListener('click', function (e) {
          var chip = e.target.closest('[data-amt]');
          if (!chip) return;
          input.value = chip.getAttribute('data-amt');
          clearError();
          preview();
          input.focus();
        });

        form.addEventListener('submit', async function (e) {
          e.preventDefault();
          var r = money.parseRupees(input.value);
          if (!r.ok) {
            err.textContent = r.error;
            box.classList.add('invalid');
            input.focus();
            return;
          }
          saveBtn.disabled = true;
          try {
            if (editing) {
              await DS.store.updateEarning(entry.id, r.paise);
              ui.toast('Entry #' + entry.seq + ' updated to ' + money.formatPaise(r.paise));
            } else {
              var added = await DS.store.addEarning(r.paise);
              ui.toast(money.formatPaise(r.paise) + ' added · ' + money.formatPaise(added.offeringPaise) + ' offering, ' + money.formatPaise(added.savingsPaise) + ' savings');
            }
            close();
          } catch (error) {
            console.error(error);
            saveBtn.disabled = false;
            err.textContent = error.userMessage || 'Could not save. Please try again.';
          }
        });

        preview();
        setTimeout(function () { input.focus(); if (editing) input.select(); }, 320);
      }
    });
  };
})();
