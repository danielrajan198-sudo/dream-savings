/*
 * Dream Savings — weekly Church Offering engine (pure functions, no DOM, no database).
 *
 * RULES
 *  - Weeks are fixed calendar weeks, Monday through Sunday. Never rolling 7-day periods.
 *  - Every earnings entry belongs to exactly one week, decided by its saved local calendar date.
 *  - Each week is its own record. Weeks are never combined; only weeks that have earnings exist.
 *  - Week 1 is the first Monday on/after the ORIGINAL app start date. Earnings made in the opening
 *    days before that Monday are not dropped: they form "Week 0" (opening days), a normal payable week.
 *  - A week's offering is the sum of its entries' offerings (each entry is exactly 10% of its amount),
 *    so entry breakdowns always add up to the week total.
 *  - Weeks are derived from earnings every time, so editing/deleting an entry can never leave a stale week.
 *    Only the Paid status (with the amount that was paid) is stored.
 *
 * Dates are 'YYYY-MM-DD' strings in the phone's local calendar; arithmetic uses whole day numbers (no DST bugs).
 */
(function (root) {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /** 'YYYY-MM-DD' -> whole days since 1970-01-01, or null if it is not a real calendar date. */
  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return Math.round(t / 86400000);
  }
  function isValidDate(s) { return parseDay(s) !== null; }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toStr(n) {
    var dt = new Date(n * 86400000);
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  }

  /** Days since Monday: Mon=0 … Sun=6 (1970-01-01 was a Thursday). */
  function dowMon(n) { return (((n + 3) % 7) + 7) % 7; }

  function mondayOf(s) { var n = parseDay(s); return toStr(n - dowMon(n)); }
  function isMonday(s) { var n = parseDay(s); return n !== null && dowMon(n) === 0; }
  function sundayOf(s) { return toStr(parseDay(mondayOf(s)) + 6); }

  /** First Monday on or after the app start date = start of Week 1. */
  function firstMonday(startStr) {
    var n = parseDay(startStr);
    return toStr(n + ((7 - dowMon(n)) % 7));
  }

  /** Week number for a week that starts on `weekStart` (a Monday). 0 = opening days before Week 1. */
  function weekNumber(weekStart, appStartStr) {
    var w = parseDay(weekStart);
    var f = parseDay(firstMonday(appStartStr));
    return w < f ? 0 : (w - f) / 7 + 1;
  }

  /** "7 – 13 Dec 2026", "28 Dec – 3 Jan 2027", "29 Dec 2026 – 4 Jan 2027" */
  function rangeLabel(startStr, endStr) {
    var a = startStr.split('-').map(Number);
    var b = endStr.split('-').map(Number);
    var left, right = b[2] + ' ' + MONTHS[b[1] - 1] + ' ' + b[0];
    if (a[0] !== b[0]) left = a[2] + ' ' + MONTHS[a[1] - 1] + ' ' + a[0];
    else if (a[1] !== b[1]) left = a[2] + ' ' + MONTHS[a[1] - 1];
    else left = String(a[2]);
    if (startStr === endStr) return right;
    return left + ' – ' + right;
  }

  function entryDay(e) {
    if (e.localDate && isValidDate(e.localDate)) return e.localDate;
    var d = new Date(e.createdAt);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /** The set of week keys (Mondays) that currently have earnings. */
  function weekKeys(earnings) {
    var keys = {};
    earnings.forEach(function (e) { keys[mondayOf(entryDay(e))] = true; });
    return keys;
  }

  /**
   * Build every week that has earnings, newest first.
   * @param earnings  earnings entries (all goals)
   * @param appStart  original app start date 'YYYY-MM-DD'
   * @param payments  map weekStart -> { status:'paid', paidAt, paidOfferingPaise }
   */
  function buildWeeks(earnings, appStart, payments) {
    payments = payments || {};
    var map = {};
    earnings.forEach(function (e) {
      var key = mondayOf(entryDay(e));
      var w = map[key];
      if (!w) {
        w = map[key] = { key: key, entries: [], grossPaise: 0, offeringPaise: 0, savingsPaise: 0 };
      }
      w.entries.push(e);
      w.grossPaise += e.grossPaise;
      w.offeringPaise += e.offeringPaise;
      w.savingsPaise += e.savingsPaise;
    });

    var appStartN = parseDay(appStart);
    var weeks = Object.keys(map).map(function (key) {
      var w = map[key];
      var startN = parseDay(key);
      var endStr = sundayOf(key);
      var rangeStart = key;
      if (startN < appStartN && appStartN <= startN + 6) rangeStart = appStart; // opening days start on the real start date
      var pay = payments[key];
      var paid = !!(pay && pay.status === 'paid');
      w.entries.sort(function (a, b) {
        return b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : (b.seq || 0) - (a.seq || 0);
      });
      w.weekNumber = weekNumber(key, appStart);
      w.startDay = rangeStart;
      w.endDay = endStr;
      w.rangeLabel = rangeLabel(rangeStart, endStr);
      w.count = w.entries.length;
      w.status = paid ? 'paid' : 'pending';
      w.paidAt = paid ? pay.paidAt : null;
      w.paidOfferingPaise = paid ? pay.paidOfferingPaise : null;
      w.changedSincePaid = paid && pay.paidOfferingPaise !== w.offeringPaise;
      w.changeDeltaPaise = paid ? w.offeringPaise - pay.paidOfferingPaise : 0;
      return w;
    });

    weeks.sort(function (a, b) { return a.key < b.key ? 1 : a.key > b.key ? -1 : 0; });
    return weeks;
  }

  /** Totals across weeks. total === paid + pending always (every week is one or the other). */
  function summarize(weeks) {
    var s = { totalPaise: 0, pendingPaise: 0, paidPaise: 0, pendingCount: 0, paidCount: 0, weekCount: weeks.length };
    weeks.forEach(function (w) {
      s.totalPaise += w.offeringPaise;
      if (w.status === 'paid') { s.paidPaise += w.offeringPaise; s.paidCount++; }
      else { s.pendingPaise += w.offeringPaise; s.pendingCount++; }
    });
    return s;
  }

  var api = {
    parseDay: parseDay, isValidDate: isValidDate, isMonday: isMonday, toStr: toStr,
    mondayOf: mondayOf, sundayOf: sundayOf, firstMonday: firstMonday, weekNumber: weekNumber,
    rangeLabel: rangeLabel, entryDay: entryDay, weekKeys: weekKeys, buildWeeks: buildWeeks, summarize: summarize
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DS = root.DS || {};
  root.DS.weeks = api;
})(typeof window !== 'undefined' ? window : globalThis);
