/*
 * Dream Savings — application state and financial services.
 *
 * The UI never touches IndexedDB directly; it calls the functions here and listens via subscribe().
 *
 * SINGLE SOURCE OF TRUTH: after every change the whole state is re-read from IndexedDB, so what the screen
 * shows is always exactly what is stored. All totals are COMPUTED from stored records, never stored separately,
 * so editing or deleting can never leave a total out of sync.
 *
 * FINANCIAL RULES ENFORCED HERE
 *  - Every earning and withdrawal belongs to one goal (goalId). Only the ACTIVE goal can be changed;
 *    archived goals are read-only because no function here edits them.
 *  - available savings = savings allocated from earnings − withdrawals (per goal).
 *  - A withdrawal can never exceed available savings, and an earnings edit/delete that would push savings
 *    below what was already withdrawn is refused (so the balance can never go negative).
 *  - Withdrawals never modify earnings or offering records.
 *  - Church offering weeks are derived from ALL earnings (see weeks.js); only paid-status is stored.
 *  - Starting a new goal archives the old one and creates a fresh one in ONE transaction. Nothing is deleted
 *    and no savings are transferred.
 */
(function () {
  'use strict';
  var DS = (window.DS = window.DS || {});
  var money = DS.money;
  var db = DS.db;
  var weeks = DS.weeks;
  var backup = DS.backup;

  var DEFAULT_GOAL = { name: 'Yamaha PSR-SX600', targetPaise: 6000000 }; // ₹60,000
  var MAX_GOAL_NAME = 60;
  var MAX_NOTE = 80;

  var state = {
    ready: false,
    goal: null,          // the active goal
    goals: [],           // all goals, oldest first
    earnings: [],        // active goal's earnings, newest first
    allEarnings: [],     // every goal's earnings, newest first
    withdrawals: [],     // active goal's withdrawals, newest first
    allWithdrawals: [],  // every goal's withdrawals, newest first
    payments: {},        // weekStart -> { weekStart, status:'paid', paidAt, paidOfferingPaise }
    appStartDate: null,  // original app start (YYYY-MM-DD), kept permanently
    lastBackupAt: null
  };
  var listeners = [];

  function subscribe(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
  }
  function emit() {
    listeners.slice().forEach(function (fn) {
      try { fn(state); } catch (e) { console.error(e); }
    });
  }

  /** An error whose message is safe and helpful to show to the person. */
  function userError(message) {
    var e = new Error(message);
    e.userMessage = message;
    return e;
  }

  function uid(prefix) {
    var rand = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    return prefix + '_' + rand;
  }

  /** Local calendar date as YYYY-MM-DD. Saved with each record so weekly grouping is stable. */
  function localDateString(d) {
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function newestFirst(a, b) {
    return b.createdAt < a.createdAt ? -1 : b.createdAt > a.createdAt ? 1 : (b.seq || 0) - (a.seq || 0);
  }

  async function readAll(t) {
    var out = {};
    for (var i = 0; i < db.STORES.length; i++) {
      var name = db.STORES[i];
      out[name] = await db.req(t.objectStore(name).getAll());
    }
    return out;
  }

  function apply(s) {
    state.goals = s.goals.slice().sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0; });
    state.goal = state.goals.filter(function (g) { return g.status === 'active'; })[0] || null;
    state.allEarnings = s.earnings.slice().sort(newestFirst);
    state.allWithdrawals = s.withdrawals.slice().sort(newestFirst);
    var gid = state.goal ? state.goal.id : null;
    state.earnings = state.allEarnings.filter(function (e) { return e.goalId === gid; });
    state.withdrawals = state.allWithdrawals.filter(function (w) { return w.goalId === gid; });
    state.payments = {};
    s.weekPayments.forEach(function (p) { state.payments[p.weekStart] = p; });
    var meta = {};
    s.meta.forEach(function (m) { meta[m.key] = m.value; });
    state.appStartDate = meta.appStartDate || null;
    state.lastBackupAt = meta.lastBackupAt || null;
  }

  async function loadAll() {
    apply(await db.tx(db.STORES, 'readonly', readAll));
  }

  /** Earliest date we can prove the app was in use (for data created before the start date was recorded). */
  function deriveAppStart(goals, earnings) {
    var best = null;
    goals.forEach(function (g) {
      var d = localDateString(new Date(g.createdAt));
      if (!best || d < best) best = d;
    });
    earnings.forEach(function (e) {
      var d = weeks.entryDay(e);
      if (!best || d < best) best = d;
    });
    return best || localDateString(new Date());
  }

  async function init() {
    await db.tx(['goals', 'earnings', 'meta'], 'readwrite', async function (t) {
      var goals = await db.req(t.objectStore('goals').getAll());
      if (!goals.some(function (g) { return g.status === 'active'; })) {
        var goal = {
          id: uid('goal'), name: DEFAULT_GOAL.name, targetPaise: DEFAULT_GOAL.targetPaise,
          status: 'active', createdAt: new Date().toISOString(), archivedAt: null
        };
        await db.req(t.objectStore('goals').put(goal));
        goals.push(goal);
      }
      var meta = t.objectStore('meta');
      var start = await db.req(meta.get('appStartDate'));
      if (!start) {
        // Part 1 data has no start date saved: use the first goal's creation day (= first launch) or earliest entry.
        var earnings = await db.req(t.objectStore('earnings').getAll());
        await db.req(meta.put({ key: 'appStartDate', value: deriveAppStart(goals, earnings) }));
      }
    });
    await loadAll();
    state.ready = true;
    emit();
  }

  /* ---------- Totals ---------- */

  function summarizeGoal(goalId, targetPaise) {
    var gross = 0, offering = 0, savings = 0, count = 0, withdrawn = 0, wdCount = 0;
    state.allEarnings.forEach(function (e) {
      if (e.goalId !== goalId) return;
      gross += e.grossPaise; offering += e.offeringPaise; savings += e.savingsPaise; count++;
    });
    state.allWithdrawals.forEach(function (w) {
      if (w.goalId !== goalId) return;
      withdrawn += w.amountPaise; wdCount++;
    });
    var available = savings - withdrawn; // total savings allocated from earnings − total withdrawals
    return {
      count: count,
      grossPaise: gross,
      offeringPaise: offering,
      savingsPaise: savings,
      withdrawnPaise: withdrawn,
      withdrawalCount: wdCount,
      availablePaise: available,
      availableSavingsPaise: available,
      targetPaise: targetPaise,
      remainingPaise: Math.max(0, targetPaise - available),
      overTargetPaise: Math.max(0, available - targetPaise),
      progressBp: money.progressBp(available, targetPaise),
      completed: savings >= targetPaise
    };
  }

  function getTotals() {
    return state.goal ? summarizeGoal(state.goal.id, state.goal.targetPaise) : summarizeGoal('', 0);
  }

  function getGoal(id) {
    return state.goals.filter(function (g) { return g.id === id; })[0] || null;
  }

  function getArchivedGoals() {
    return state.goals
      .filter(function (g) { return g.status === 'archived'; })
      .sort(function (a, b) {
        if (a.archivedAt !== b.archivedAt) return a.archivedAt < b.archivedAt ? 1 : -1;
        return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0; // tie: newest goal first
      })
      .map(function (g) { return { goal: g, summary: summarizeGoal(g.id, g.targetPaise) }; });
  }

  function getGoalDetail(id) {
    var goal = getGoal(id);
    if (!goal) return null;
    return {
      goal: goal,
      summary: summarizeGoal(goal.id, goal.targetPaise),
      earnings: state.allEarnings.filter(function (e) { return e.goalId === id; }),
      withdrawals: state.allWithdrawals.filter(function (w) { return w.goalId === id; })
    };
  }

  /* ---------- Church offering weeks (derived) ---------- */

  function getWeeks() { return weeks.buildWeeks(state.allEarnings, state.appStartDate, state.payments); }
  function getChurchSummary() { return weeks.summarize(getWeeks()); }

  /** Mark a week 'paid' (or paid again, to accept an updated amount) or back to 'pending'. */
  async function setWeekStatus(weekStart, status) {
    var week = getWeeks().filter(function (w) { return w.key === weekStart; })[0];
    if (!week) throw userError('That week has no earnings, so it has no offering.');
    if (status === 'paid') {
      await db.put('weekPayments', {
        weekStart: weekStart, status: 'paid', paidAt: new Date().toISOString(), paidOfferingPaise: week.offeringPaise
      });
    } else if (status === 'pending') {
      await db.tx(['weekPayments'], 'readwrite', function (t) { return db.req(t.objectStore('weekPayments').delete(weekStart)); });
    } else {
      throw new Error('Unknown status.');
    }
    await loadAll();
    emit();
  }

  /* ---------- Earnings ---------- */

  function validateGross(grossPaise) {
    if (!Number.isSafeInteger(grossPaise) || grossPaise <= 0 || grossPaise > money.MAX_ENTRY_PAISE) {
      throw new Error('Invalid earnings amount.');
    }
  }

  /** Savings may never drop below what has already been withdrawn. */
  function assertNotBelowWithdrawn(newSavingsTotal) {
    var t = getTotals();
    if (newSavingsTotal < t.withdrawnPaise) {
      throw userError('This would leave your savings below the ' + money.formatPaise(t.withdrawnPaise) +
        ' you have already withdrawn, so it was not changed.');
    }
  }

  function activeEntry(id) {
    var entry = state.earnings.filter(function (e) { return e.id === id; })[0];
    if (!entry) throw userError('That entry could not be found. Entries of archived goals cannot be changed.');
    return entry;
  }

  /** Add one earnings entry. Date/time are recorded automatically. */
  async function addEarning(grossPaise) {
    validateGross(grossPaise);
    var split = money.splitEarnings(grossPaise);
    var now = new Date();
    var goalId = state.goal.id;
    var entry = await db.tx(['earnings', 'meta'], 'readwrite', async function (t) {
      var meta = t.objectStore('meta');
      var cur = await db.req(meta.get('earningSeq'));
      var seq = (cur ? cur.value : 0) + 1;
      await db.req(meta.put({ key: 'earningSeq', value: seq }));
      var e = {
        id: uid('earn'), seq: seq, goalId: goalId,
        createdAt: now.toISOString(), localDate: localDateString(now),
        grossPaise: grossPaise, offeringPaise: split.offeringPaise, savingsPaise: split.savingsPaise,
        updatedAt: null
      };
      await db.req(t.objectStore('earnings').add(e));
      return e;
    });
    await loadAll();
    emit();
    return entry;
  }

  /** Change the amount of an entry. Its original date, time and number are kept; its week cannot change. */
  async function updateEarning(id, grossPaise) {
    validateGross(grossPaise);
    var existing = activeEntry(id);
    var split = money.splitEarnings(grossPaise);
    assertNotBelowWithdrawn(getTotals().savingsPaise - existing.savingsPaise + split.savingsPaise);
    var updated = Object.assign({}, existing, {
      grossPaise: grossPaise, offeringPaise: split.offeringPaise, savingsPaise: split.savingsPaise,
      updatedAt: new Date().toISOString()
    });
    await db.put('earnings', updated);
    await loadAll();
    emit();
    return updated;
  }

  async function deleteEarning(id) {
    var existing = activeEntry(id);
    assertNotBelowWithdrawn(getTotals().savingsPaise - existing.savingsPaise);
    // A paid week that ends up with no earnings no longer exists, so its payment record goes with it.
    var remaining = state.allEarnings.filter(function (e) { return e.id !== id; });
    var liveWeeks = weeks.weekKeys(remaining);
    var orphans = Object.keys(state.payments).filter(function (k) { return !liveWeeks[k]; });
    await db.tx(['earnings', 'weekPayments'], 'readwrite', async function (t) {
      await db.req(t.objectStore('earnings').delete(id));
      for (var i = 0; i < orphans.length; i++) await db.req(t.objectStore('weekPayments').delete(orphans[i]));
    });
    await loadAll();
    emit();
  }

  /* ---------- Withdrawals ---------- */

  async function addWithdrawal(amountPaise, note) {
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw userError('Enter a withdrawal amount above ₹0.');
    var available = getTotals().availablePaise;
    if (amountPaise > available) {
      throw userError('You can withdraw at most ' + money.formatPaise(available) + ' — that is your available savings.');
    }
    var now = new Date();
    var goalId = state.goal.id;
    var cleanNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE);
    var rec = await db.tx(['withdrawals', 'meta'], 'readwrite', async function (t) {
      var meta = t.objectStore('meta');
      var cur = await db.req(meta.get('withdrawalSeq'));
      var seq = (cur ? cur.value : 0) + 1;
      await db.req(meta.put({ key: 'withdrawalSeq', value: seq }));
      var w = {
        id: uid('wd'), seq: seq, goalId: goalId, amountPaise: amountPaise, note: cleanNote,
        createdAt: now.toISOString(), localDate: localDateString(now)
      };
      await db.req(t.objectStore('withdrawals').add(w));
      return w;
    });
    await loadAll();
    emit();
    return rec;
  }

  /* ---------- Goals ---------- */

  function cleanGoalName(name) { return String(name || '').replace(/\s+/g, ' ').trim(); }
  function validateGoal(name, targetPaise) {
    var n = cleanGoalName(name);
    if (!n) return 'Enter a name for your goal.';
    if (n.length > MAX_GOAL_NAME) return 'Keep the goal name to ' + MAX_GOAL_NAME + ' characters or fewer.';
    if (!Number.isSafeInteger(targetPaise) || targetPaise <= 0 || targetPaise > money.MAX_GOAL_PAISE) return 'Enter a valid target amount.';
    return null;
  }

  /** Archive the active goal (with all its records) and start a fresh one — atomically. */
  async function startNewGoal(name, targetPaise) {
    var problem = validateGoal(name, targetPaise);
    if (problem) throw userError(problem);
    var old = state.goal;
    var completed = summarizeGoal(old.id, old.targetPaise).completed;
    var now = new Date().toISOString();
    var fresh = {
      id: uid('goal'), name: cleanGoalName(name), targetPaise: targetPaise,
      status: 'active', createdAt: now, archivedAt: null
    };
    await db.tx(['goals'], 'readwrite', async function (t) {
      var goals = t.objectStore('goals');
      await db.req(goals.put(Object.assign({}, old, { status: 'archived', archivedAt: now, completed: completed })));
      await db.req(goals.add(fresh));
    });
    await loadAll();
    emit();
    return fresh;
  }

  /* ---------- Backup & restore ---------- */

  async function exportBackup() {
    var snap = await db.tx(db.STORES, 'readonly', readAll);
    var meta = {};
    snap.meta.forEach(function (m) { meta[m.key] = m.value; });
    var now = new Date();
    var data = backup.build(snap, meta, now.toISOString());
    await db.put('meta', { key: 'lastBackupAt', value: now.toISOString() });
    state.lastBackupAt = now.toISOString();
    emit();
    return { data: data, filename: backup.fileName(now) };
  }

  /**
   * Replace ALL data with an already-validated backup (the `data` from backup.validate()).
   * One all-or-nothing transaction: if anything fails, the existing data stays exactly as it was.
   */
  async function restoreBackup(clean) {
    await db.tx(db.STORES, 'readwrite', async function (t) {
      var sets = [
        ['goals', clean.goals], ['earnings', clean.earnings],
        ['withdrawals', clean.withdrawals], ['weekPayments', clean.weekPayments]
      ];
      for (var i = 0; i < sets.length; i++) {
        var store = t.objectStore(sets[i][0]);
        await db.req(store.clear());
        for (var j = 0; j < sets[i][1].length; j++) await db.req(store.put(sets[i][1][j]));
      }
      var meta = t.objectStore('meta');
      await db.req(meta.put({ key: 'appStartDate', value: clean.settings.appStartDate }));
      await db.req(meta.put({ key: 'earningSeq', value: clean.settings.earningSeq }));
      await db.req(meta.put({ key: 'withdrawalSeq', value: clean.settings.withdrawalSeq }));
    });
    await loadAll();
    emit();
  }

  DS.store = {
    state: state,
    init: init,
    subscribe: subscribe,
    userError: userError,
    // totals / queries
    getTotals: getTotals,
    getGoal: getGoal,
    getGoalDetail: getGoalDetail,
    getArchivedGoals: getArchivedGoals,
    getWeeks: getWeeks,
    getChurchSummary: getChurchSummary,
    // earnings
    addEarning: addEarning,
    updateEarning: updateEarning,
    deleteEarning: deleteEarning,
    // church offering
    setWeekStatus: setWeekStatus,
    // withdrawals
    addWithdrawal: addWithdrawal,
    // goals
    cleanGoalName: cleanGoalName,
    validateGoal: validateGoal,
    startNewGoal: startNewGoal,
    // backup
    exportBackup: exportBackup,
    restoreBackup: restoreBackup,
    MAX_GOAL_NAME: MAX_GOAL_NAME,
    MAX_NOTE: MAX_NOTE
  };
})();
