/* Dream Savings — Settings: goal management, backup, restore, app information. */
(function () {
  'use strict';
  var DS = window.DS;
  var ui = DS.ui;
  var money = DS.money;
  DS.views = DS.views || {};

  var APP_VERSION = '1.0.0';

  function download(filename, text) {
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function errorList(errors) {
    return '<ul class="err-list">' + errors.map(function (e) { return '<li>' + ui.esc(e) + '</li>'; }).join('') + '</ul>';
  }

  /** Read, parse and validate a chosen file; then show the confirmation sheet. Nothing is changed until Confirm. */
  async function handleRestoreFile(file) {
    function fail(title, lines) {
      ui.openSheet({
        title: title,
        body: '<p class="sheet-note">Your existing data has not been changed.</p>' + errorList(lines) +
          '<button type="button" class="btn btn-ghost btn-block" data-close>Close</button>'
      });
    }
    if (file.size > DS.backup.MAX_FILE_BYTES) return fail('Backup not accepted', ['The file is too large to be a Dream Savings backup.']);
    var text;
    try { text = await file.text(); } catch (e) { return fail('Could not read file', ['The file could not be read.']); }
    var raw;
    try { raw = JSON.parse(text); } catch (e) { return fail('Invalid backup file', ['This file is not valid JSON, so it cannot be a Dream Savings backup.']); }
    var res = DS.backup.validate(raw);
    if (!res.ok) return fail('Backup not accepted', res.errors);

    var s = res.summary;
    var cur = DS.store.state;
    ui.openSheet({
      title: 'Restore this backup?',
      body:
        '<p class="sheet-note">The backup passed all checks. Restoring <b>replaces everything currently in the app</b> with the backup contents.</p>' +
        '<div class="panel review"><p class="eyebrow">Backup file</p>' +
          '<div class="kv"><span>Saved on</span><span>' + ui.esc(ui.fmtDateTime(s.exportedAt)) + '</span></div>' +
          '<div class="kv"><span>Active goal</span><span>' + ui.esc(s.activeGoalName) + '</span></div>' +
          '<div class="kv"><span>Archived goals</span><span>' + s.archivedCount + '</span></div>' +
          '<div class="kv"><span>Earnings entries</span><span>' + s.earningCount + '</span></div>' +
          '<div class="kv"><span>Withdrawals</span><span>' + s.withdrawalCount + '</span></div>' +
          '<div class="kv"><span>Paid offering weeks</span><span>' + s.paidWeekCount + '</span></div>' +
        '</div>' +
        '<div class="panel review"><p class="eyebrow">Currently in the app (will be replaced)</p>' +
          '<div class="kv"><span>Active goal</span><span>' + ui.esc(cur.goal.name) + '</span></div>' +
          '<div class="kv"><span>Goals</span><span>' + cur.goals.length + '</span></div>' +
          '<div class="kv"><span>Earnings entries</span><span>' + cur.allEarnings.length + '</span></div>' +
          '<div class="kv"><span>Withdrawals</span><span>' + cur.allWithdrawals.length + '</span></div>' +
        '</div>' +
        '<p class="status-note">Tip: use “Backup data” first if you want to keep what is on this device now.</p>' +
        '<p class="field-error" id="rs-err" role="alert"></p>' +
        '<div class="dialog-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button>' +
        '<button type="button" class="btn btn-danger" data-restore>Replace &amp; restore</button></div>',
      onMount: function (rootEl, close) {
        var btn = rootEl.querySelector('[data-restore]');
        var err = rootEl.querySelector('#rs-err');
        rootEl.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) close(); });
        btn.addEventListener('click', async function () {
          btn.disabled = true;
          try {
            await DS.store.restoreBackup(res.data);
            close();
            location.hash = '#/home';
            ui.toast('Backup restored');
          } catch (e) {
            console.error(e);
            btn.disabled = false;
            err.textContent = 'Restore failed and your existing data was kept. Please try again.';
          }
        });
      }
    });
  }

  DS.views.settings = function (root) {
    root.innerHTML =
      '<div class="screen">' +
        '<div class="screen-head"><div><h1 class="page-title">Settings</h1><p class="page-sub">Manage your app</p></div></div>' +
        '<p class="eyebrow section-label" style="margin-top:4px">Goal</p>' +
        '<div class="panel"><div class="kv"><span>Current goal</span><span data-goal></span></div></div>' +
        '<div class="card-list" style="margin-top:12px">' +
          '<button type="button" class="card-link" data-newgoal><span class="card-ic gold">' + ui.icon('flag') + '</span>' +
            '<span class="card-body"><p class="card-title">Start a new goal</p><p class="card-sub">Archives the current goal and starts fresh</p></span>' +
            '<span class="card-chev">' + ui.icon('chevron') + '</span></button>' +
        '</div>' +
        '<p class="eyebrow section-label">Your data</p>' +
        '<div class="card-list">' +
          '<button type="button" class="card-link" data-backup><span class="card-ic">' + ui.icon('download') + '</span>' +
            '<span class="card-body"><p class="card-title">Backup data</p><p class="card-sub" data-backup-sub></p></span>' +
            '<span class="card-chev">' + ui.icon('chevron') + '</span></button>' +
          '<button type="button" class="card-link" data-restore-btn><span class="card-ic">' + ui.icon('upload') + '</span>' +
            '<span class="card-body"><p class="card-title">Restore data</p><p class="card-sub">Load a backup file from this phone</p></span>' +
            '<span class="card-chev">' + ui.icon('chevron') + '</span></button>' +
        '</div>' +
        '<input type="file" accept=".json,application/json" data-file hidden>' +
        '<p class="eyebrow section-label">App information</p>' +
        '<div class="panel">' +
          '<div class="kv"><span>App</span><span>Dream Savings</span></div>' +
          '<div class="kv"><span>Version</span><span>' + APP_VERSION + '</span></div>' +
          '<div class="kv"><span>Using since</span><span data-start></span></div>' +
          '<div class="kv"><span>Data storage</span><span>On this device only</span></div>' +
          '<div class="kv"><span>Works offline</span><span data-offline></span></div>' +
        '</div>' +
      '</div>';

    var q = function (s) { return root.querySelector(s); };
    var fileInput = q('[data-file]');

    q('[data-newgoal]').addEventListener('click', function () { ui.openNewGoalSheet(); });

    q('[data-backup]').addEventListener('click', async function () {
      try {
        var out = await DS.store.exportBackup();
        download(out.filename, JSON.stringify(out.data, null, 2));
        ui.toast('Backup saved: ' + out.filename);
      } catch (e) {
        console.error(e);
        ui.toast('Could not create the backup', 'error');
      }
    });

    q('[data-restore-btn]').addEventListener('click', function () { fileInput.value = ''; fileInput.click(); });
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (f) handleRestoreFile(f);
    });

    function update() {
      var st = DS.store.state;
      q('[data-goal]').textContent = st.goal ? st.goal.name + ' · ' + money.formatPaise(st.goal.targetPaise) : '—';
      q('[data-start]').textContent = st.appStartDate ? DS.weeks.rangeLabel(st.appStartDate, st.appStartDate) : '—';
      var off = DS.pwa && DS.pwa.state;
      q('[data-offline]').textContent = !off || !off.supported ? 'Not supported here'
        : off.offlineReady ? 'Yes, ready' : 'Getting ready…';
      q('[data-backup-sub]').textContent = st.lastBackupAt ? 'Last backup ' + ui.fmtDateTime(st.lastBackupAt) : 'Save all your records to a file';
    }
    update();
    return { update: update };
  };
})();
