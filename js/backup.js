/*
 * Dream Savings — backup file format and strict validation (pure functions, no DOM, no database).
 *
 * validate() never touches the database. It returns either a list of problems, or a CLEAN copy of the data
 * (only known fields, rebuilt as fresh objects) that is safe to write. Nothing is restored unless every check passes.
 */
(function (root) {
  'use strict';

  var money = (typeof module !== 'undefined' && module.exports) ? require('./money.js') : root.DS.money;
  var weeks = (typeof module !== 'undefined' && module.exports) ? require('./weeks.js') : root.DS.weeks;

  var FORMAT = 'dream-savings-backup';
  var FORMAT_VERSION = 1;
  var MAX_FILE_BYTES = 5 * 1024 * 1024;
  var MAX_ROWS = 50000;
  var MAX_PAISE = 1000000000000; // generous ceiling for any sum-like field

  function isId(v) { return typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v); }
  function isIso(v) { return typeof v === 'string' && v.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(v) && !isNaN(Date.parse(v)); }
  function isInt(v, min, max) { return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max; }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  /** Build the plain object that gets written to the backup file. rows = raw store contents. */
  function build(rows, meta, nowIso) {
    function byCreated(a, b) { return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0; }
    return {
      app: 'Dream Savings',
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      exportedAt: nowIso,
      settings: {
        appStartDate: meta.appStartDate,
        earningSeq: meta.earningSeq || 0,
        withdrawalSeq: meta.withdrawalSeq || 0
      },
      goals: rows.goals.slice().sort(byCreated),
      earnings: rows.earnings.slice().sort(byCreated),
      withdrawals: rows.withdrawals.slice().sort(byCreated),
      weekPayments: rows.weekPayments.slice().sort(function (a, b) { return a.weekStart < b.weekStart ? -1 : 1; })
    };
  }

  function fileName(now) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return 'Dream-Savings-Backup-' + now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate()) + '.json';
  }

  /** @returns {{ok:false, errors:string[]} | {ok:true, data:Object, summary:Object}} */
  function validate(raw) {
    var errors = [];
    function err(msg) { if (errors.length < 12) errors.push(msg); }

    if (!isObj(raw)) return { ok: false, errors: ['This file is not a Dream Savings backup.'] };
    if (raw.format !== FORMAT) return { ok: false, errors: ['This file is not a Dream Savings backup.'] };
    if (!isInt(raw.formatVersion, 1, 1000)) return { ok: false, errors: ['The backup has no valid version number.'] };
    if (raw.formatVersion > FORMAT_VERSION) {
      return { ok: false, errors: ['This backup was made by a newer version of the app (format ' + raw.formatVersion + '). Update the app, then try again.'] };
    }
    if (!isIso(raw.exportedAt)) err('The backup date is missing or invalid.');
    if (!isObj(raw.settings)) err('The backup settings are missing.');

    ['goals', 'earnings', 'withdrawals', 'weekPayments'].forEach(function (k) {
      if (!Array.isArray(raw[k])) err('"' + k + '" is missing or damaged.');
      else if (raw[k].length > MAX_ROWS) err('"' + k + '" has too many records.');
    });
    if (errors.length) return { ok: false, errors: errors };

    var settings = raw.settings;
    if (!weeks.isValidDate(settings.appStartDate)) err('The original app start date is missing or invalid.');
    if (!isInt(settings.earningSeq, 0, 1e9)) err('The entry counter is invalid.');
    if (!isInt(settings.withdrawalSeq, 0, 1e9)) err('The withdrawal counter is invalid.');

    /* ---- goals ---- */
    var goals = [], goalIds = {}, activeCount = 0;
    raw.goals.forEach(function (g, i) {
      var at = 'Goal ' + (i + 1);
      if (!isObj(g)) return err(at + ' is damaged.');
      if (!isId(g.id)) return err(at + ' has an invalid ID.');
      if (goalIds[g.id]) return err(at + ' is a duplicate.');
      if (typeof g.name !== 'string' || !g.name.trim() || g.name.length > 100) return err(at + ' has an invalid name.');
      if (!isInt(g.targetPaise, 1, money.MAX_GOAL_PAISE)) return err(at + ' has an invalid target amount.');
      if (g.status !== 'active' && g.status !== 'archived') return err(at + ' has an unknown status.');
      if (!isIso(g.createdAt)) return err(at + ' has an invalid start date.');
      if (g.status === 'archived' && !isIso(g.archivedAt)) return err(at + ' is archived but has no valid archive date.');
      if (g.status === 'active' && g.archivedAt != null) return err(at + ' is active but has an archive date.');
      goalIds[g.id] = true;
      if (g.status === 'active') activeCount++;
      goals.push({
        id: g.id, name: g.name.trim(), targetPaise: g.targetPaise, status: g.status,
        createdAt: g.createdAt, archivedAt: g.status === 'archived' ? g.archivedAt : null,
        completed: typeof g.completed === 'boolean' ? g.completed : null
      });
    });
    if (!raw.goals.length) err('The backup contains no goals.');
    else if (activeCount !== 1) err('The backup must contain exactly one active goal (found ' + activeCount + ').');

    /* ---- earnings ---- */
    var earnings = [], earnIds = {}, earnSeqs = {}, maxEarnSeq = 0;
    var savingsByGoal = {}, withdrawnByGoal = {};
    raw.earnings.forEach(function (e, i) {
      var at = 'Earnings entry ' + (i + 1);
      if (!isObj(e)) return err(at + ' is damaged.');
      if (!isId(e.id)) return err(at + ' has an invalid ID.');
      if (earnIds[e.id]) return err(at + ' is a duplicate.');
      if (!isInt(e.seq, 1, 1e9)) return err(at + ' has an invalid number.');
      if (earnSeqs[e.seq]) return err(at + ' repeats entry number #' + e.seq + '.');
      if (!isId(e.goalId) || !goalIds[e.goalId]) return err(at + ' points to a goal that does not exist.');
      if (!isIso(e.createdAt)) return err(at + ' has an invalid date and time.');
      if (!weeks.isValidDate(e.localDate)) return err(at + ' has an invalid calendar date.');
      if (!isInt(e.grossPaise, 1, money.MAX_ENTRY_PAISE)) return err(at + ' has an invalid amount.');
      var split = money.splitEarnings(e.grossPaise);
      if (e.offeringPaise !== split.offeringPaise || e.savingsPaise !== split.savingsPaise) {
        return err(at + ' (#' + e.seq + ') has offering and savings that do not match its amount.');
      }
      if (e.updatedAt != null && !isIso(e.updatedAt)) return err(at + ' has an invalid edit date.');
      earnIds[e.id] = true; earnSeqs[e.seq] = true;
      if (e.seq > maxEarnSeq) maxEarnSeq = e.seq;
      savingsByGoal[e.goalId] = (savingsByGoal[e.goalId] || 0) + e.savingsPaise;
      earnings.push({
        id: e.id, seq: e.seq, goalId: e.goalId, createdAt: e.createdAt, localDate: e.localDate,
        grossPaise: e.grossPaise, offeringPaise: e.offeringPaise, savingsPaise: e.savingsPaise,
        updatedAt: e.updatedAt == null ? null : e.updatedAt
      });
    });

    /* ---- withdrawals ---- */
    var withdrawals = [], wdIds = {}, wdSeqs = {}, maxWdSeq = 0;
    raw.withdrawals.forEach(function (w, i) {
      var at = 'Withdrawal ' + (i + 1);
      if (!isObj(w)) return err(at + ' is damaged.');
      if (!isId(w.id)) return err(at + ' has an invalid ID.');
      if (wdIds[w.id]) return err(at + ' is a duplicate.');
      if (!isInt(w.seq, 1, 1e9)) return err(at + ' has an invalid number.');
      if (wdSeqs[w.seq]) return err(at + ' repeats withdrawal number #' + w.seq + '.');
      if (!isId(w.goalId) || !goalIds[w.goalId]) return err(at + ' points to a goal that does not exist.');
      if (!isInt(w.amountPaise, 1, MAX_PAISE)) return err(at + ' has an invalid amount.');
      if (!isIso(w.createdAt)) return err(at + ' has an invalid date and time.');
      if (!weeks.isValidDate(w.localDate)) return err(at + ' has an invalid calendar date.');
      if (w.note != null && (typeof w.note !== 'string' || w.note.length > 200)) return err(at + ' has an invalid note.');
      wdIds[w.id] = true; wdSeqs[w.seq] = true;
      if (w.seq > maxWdSeq) maxWdSeq = w.seq;
      withdrawnByGoal[w.goalId] = (withdrawnByGoal[w.goalId] || 0) + w.amountPaise;
      withdrawals.push({
        id: w.id, seq: w.seq, goalId: w.goalId, amountPaise: w.amountPaise, note: w.note || '',
        createdAt: w.createdAt, localDate: w.localDate
      });
    });

    /* A goal can never have withdrawn more than it saved. */
    Object.keys(withdrawnByGoal).forEach(function (gid) {
      if (withdrawnByGoal[gid] > (savingsByGoal[gid] || 0)) {
        err('Withdrawals for a goal are larger than the savings recorded for it.');
      }
    });

    /* ---- week payments ---- */
    var keys = weeks.weekKeys(earnings);
    var payments = [], payKeys = {}, ignoredPayments = 0;
    raw.weekPayments.forEach(function (p, i) {
      var at = 'Offering payment ' + (i + 1);
      if (!isObj(p)) return err(at + ' is damaged.');
      if (!weeks.isValidDate(p.weekStart) || !weeks.isMonday(p.weekStart)) return err(at + ' has an invalid week.');
      if (payKeys[p.weekStart]) return err(at + ' is a duplicate week.');
      if (p.status !== 'paid') return err(at + ' has an unknown status.');
      if (!isIso(p.paidAt)) return err(at + ' has an invalid payment date.');
      if (!isInt(p.paidOfferingPaise, 0, MAX_PAISE)) return err(at + ' has an invalid amount.');
      payKeys[p.weekStart] = true;
      if (!keys[p.weekStart]) { ignoredPayments++; return; } // a paid week with no earnings does not exist
      payments.push({ weekStart: p.weekStart, status: 'paid', paidAt: p.paidAt, paidOfferingPaise: p.paidOfferingPaise });
    });

    if (errors.length) return { ok: false, errors: errors };

    var active = goals.filter(function (g) { return g.status === 'active'; })[0];
    // Archived goals keep a completed flag; if the file lacks one, work it out from the records.
    goals.forEach(function (g) {
      if (g.status === 'archived' && g.completed === null) g.completed = (savingsByGoal[g.id] || 0) >= g.targetPaise;
      if (g.status === 'active') delete g.completed;
    });

    return {
      ok: true,
      data: {
        settings: {
          appStartDate: settings.appStartDate,
          earningSeq: Math.max(settings.earningSeq, maxEarnSeq),
          withdrawalSeq: Math.max(settings.withdrawalSeq, maxWdSeq)
        },
        goals: goals, earnings: earnings, withdrawals: withdrawals, weekPayments: payments
      },
      summary: {
        exportedAt: raw.exportedAt,
        appStartDate: settings.appStartDate,
        activeGoalName: active.name,
        goalCount: goals.length,
        archivedCount: goals.length - 1,
        earningCount: earnings.length,
        withdrawalCount: withdrawals.length,
        paidWeekCount: payments.length,
        ignoredPayments: ignoredPayments
      }
    };
  }

  var api = {
    FORMAT: FORMAT, FORMAT_VERSION: FORMAT_VERSION, MAX_FILE_BYTES: MAX_FILE_BYTES,
    build: build, fileName: fileName, validate: validate
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DS = root.DS || {};
  root.DS.backup = api;
})(typeof window !== 'undefined' ? window : globalThis);
