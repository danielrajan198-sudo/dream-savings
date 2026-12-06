/*
 * Dream Savings — IndexedDB wrapper.
 *
 * Stores:
 *   goals         { id, name, targetPaise, status: 'active' | 'archived', createdAt, archivedAt, completed }
 *   earnings      { id, seq, goalId, createdAt, localDate, grossPaise, offeringPaise, savingsPaise, updatedAt }
 *   meta          { key, value }   keys: earningSeq, withdrawalSeq, appStartDate (YYYY-MM-DD), lastBackupAt
 *   withdrawals   { id, seq, goalId, amountPaise, note, createdAt, localDate }                (added in v2)
 *   weekPayments  { weekStart (Monday, YYYY-MM-DD), status: 'paid', paidAt, paidOfferingPaise } (added in v2)
 *
 * Weekly offering records themselves are NOT stored: they are always derived from earnings, so they
 * can never drift out of sync. Only the payment status of a week is stored (weekPayments).
 *
 * MIGRATIONS: each `if (old < N)` block only ADDS things, so existing data is never touched.
 * Raise DB_VERSION and add a new block for future changes.
 */
(function () {
  'use strict';
  var DS = (window.DS = window.DS || {});

  var DB_NAME = 'dream-savings';
  var DB_VERSION = 2;
  var STORES = ['goals', 'earnings', 'withdrawals', 'weekPayments', 'meta'];
  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB is not available in this browser.'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = req.result;
        var old = e.oldVersion;
        if (old < 1) {
          db.createObjectStore('goals', { keyPath: 'id' });
          var earnings = db.createObjectStore('earnings', { keyPath: 'id' });
          earnings.createIndex('byGoal', 'goalId');
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (old < 2) {
          // Stage A: withdrawals and church-offering payment status. Part 1 data is left untouched.
          var withdrawals = db.createObjectStore('withdrawals', { keyPath: 'id' });
          withdrawals.createIndex('byGoal', 'goalId');
          db.createObjectStore('weekPayments', { keyPath: 'weekStart' });
        }
        // if (old < 3) { ...future migrations... }
      };
      req.onsuccess = function () {
        var db = req.result;
        db.onversionchange = function () { db.close(); };
        resolve(db);
      };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('Database is blocked by another open tab. Close other tabs and reload.')); };
    });
    dbPromise.catch(function () { dbPromise = null; });
    return dbPromise;
  }

  /** Wrap an IDBRequest in a Promise. */
  function req(r) {
    return new Promise(function (resolve, reject) {
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
  }

  /**
   * Run `fn(transaction)` inside one transaction. Resolves with fn's return value only after
   * the transaction has fully committed; any error aborts everything (all-or-nothing).
   */
  function tx(stores, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(stores, mode);
        var out;
        t.oncomplete = function () { resolve(out); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error('Transaction aborted')); };
        Promise.resolve()
          .then(function () { return fn(t); })
          .then(function (v) { out = v; })
          .catch(function (err) {
            try { t.abort(); } catch (_) { /* already finished */ }
            reject(err);
          });
      });
    });
  }

  function getAll(store) {
    return tx([store], 'readonly', function (t) { return req(t.objectStore(store).getAll()); });
  }
  function getAllByIndex(store, index, key) {
    return tx([store], 'readonly', function (t) {
      return req(t.objectStore(store).index(index).getAll(key));
    });
  }
  function put(store, value) {
    return tx([store], 'readwrite', function (t) { return req(t.objectStore(store).put(value)); });
  }

  DS.db = { STORES: STORES, open: open, req: req, tx: tx, getAll: getAll, getAllByIndex: getAllByIndex, put: put };
})();
