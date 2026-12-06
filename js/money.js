/*
 * Dream Savings — money utilities.
 *
 * RULE: all money is stored and calculated as INTEGER PAISE (1 rupee = 100 paise).
 * Floating-point numbers are never used for amounts, so there are no rounding errors.
 * Rupees only appear as text for input and display.
 */
(function (root) {
  'use strict';

  var MAX_ENTRY_PAISE = 100000000; // ₹10,00,000 per single entry (sanity limit)
  var OFFERING_PERCENT = 10;
  var SAVINGS_PERCENT = 90;

  var MAX_GOAL_PAISE = 1000000000; // ₹1,00,00,000 maximum goal target

  /**
   * Parse what the user typed (e.g. "500", "250.5") into integer paise.
   * opts.maxPaise overrides the per-entry limit; opts.maxMessage overrides the error text.
   */
  function parseRupees(input, opts) {
    var max = (opts && opts.maxPaise) || MAX_ENTRY_PAISE;
    var s = String(input == null ? '' : input).replace(/[₹\s]/g, '');
    if (s === '') return { ok: false, error: 'Enter the amount you earned.' };
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(s)) {
      return { ok: false, error: 'Use numbers only, with up to 2 decimal places.' };
    }
    var parts = s.split('.');
    var whole = parts[0] || '0';
    if (whole.length > 9) return { ok: false, error: 'That amount is too large for one entry.' };
    var frac = ((parts[1] || '') + '00').slice(0, 2);
    var paise = parseInt(whole, 10) * 100 + parseInt(frac, 10);
    if (paise <= 0) return { ok: false, error: 'Amount must be more than ₹0.' };
    if (paise > max) {
      return { ok: false, error: (opts && opts.maxMessage) || 'Maximum for one entry is ' + formatPaise(MAX_ENTRY_PAISE) + '.' };
    }
    return { ok: true, paise: paise };
  }

  /**
   * Split gross earnings into 10% church offering + 90% keyboard savings.
   * Offering = 10% rounded half-up to the nearest paisa; savings = the exact remainder,
   * so offering + savings ALWAYS equals gross.
   */
  function splitEarnings(grossPaise) {
    var offeringPaise = Math.floor((grossPaise + 5) / 10);
    return { offeringPaise: offeringPaise, savingsPaise: grossPaise - offeringPaise };
  }

  function groupIndian(intStr) {
    if (intStr.length <= 3) return intStr;
    var last3 = intStr.slice(-3);
    var rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return rest + ',' + last3;
  }

  /** ₹1,23,456 (decimals shown only when there are paise, or when opts.fixed). */
  function formatPaise(paise, opts) {
    var neg = paise < 0;
    var a = Math.abs(paise);
    var r = Math.floor(a / 100);
    var p = a % 100;
    var s = groupIndian(String(r));
    if (p !== 0 || (opts && opts.fixed)) s += '.' + (p < 10 ? '0' : '') + p;
    return (neg ? '-' : '') + '₹' + s;
  }

  /** Paise -> editable text for an input box ("500" or "250.50"). */
  function toInputValue(paise) {
    var r = Math.floor(paise / 100);
    var p = paise % 100;
    return p === 0 ? String(r) : r + '.' + (p < 10 ? '0' : '') + p;
  }

  /** Progress in basis points (0–10000 = 0.00%–100.00%), floored and capped at 100%. */
  function progressBp(savedPaise, targetPaise) {
    if (!(targetPaise > 0) || !(savedPaise > 0)) return 0;
    return Math.min(10000, Math.floor((savedPaise * 10000) / targetPaise));
  }

  /** Basis points -> "45.67" (always exactly two decimals). */
  function formatBp(bp) {
    var whole = Math.floor(bp / 100);
    var frac = bp % 100;
    return whole + '.' + (frac < 10 ? '0' : '') + frac;
  }

  var api = {
    MAX_ENTRY_PAISE: MAX_ENTRY_PAISE,
    MAX_GOAL_PAISE: MAX_GOAL_PAISE,
    OFFERING_PERCENT: OFFERING_PERCENT,
    SAVINGS_PERCENT: SAVINGS_PERCENT,
    parseRupees: parseRupees,
    splitEarnings: splitEarnings,
    formatPaise: formatPaise,
    toInputValue: toInputValue,
    progressBp: progressBp,
    formatBp: formatBp
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DS = root.DS || {};
  root.DS.money = api;
})(typeof window !== 'undefined' ? window : globalThis);
