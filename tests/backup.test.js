// Run with:  node tests/backup.test.js
const assert = require('assert');
const b = require('../js/backup.js');
const m = require('../js/money.js');

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok  -', name); }
const clone = (o) => JSON.parse(JSON.stringify(o));

function earn(seq, goalId, day, gross) {
  const s = m.splitEarnings(gross);
  return { id: 'e' + seq, seq, goalId, createdAt: day + 'T08:00:00.000Z', localDate: day, grossPaise: gross, offeringPaise: s.offeringPaise, savingsPaise: s.savingsPaise, updatedAt: null };
}
function good() {
  const rows = {
    goals: [
      { id: 'g1', name: 'Yamaha PSR-SX600', targetPaise: 6000000, status: 'archived', createdAt: '2026-12-05T01:00:00.000Z', archivedAt: '2026-12-20T01:00:00.000Z', completed: false },
      { id: 'g2', name: 'Headphones', targetPaise: 500000, status: 'active', createdAt: '2026-12-20T01:00:00.000Z', archivedAt: null }
    ],
    earnings: [earn(1, 'g1', '2026-12-07', 50000), earn(2, 'g1', '2026-12-13', 20000), earn(3, 'g2', '2026-12-21', 10000)],
    withdrawals: [{ id: 'w1', seq: 1, goalId: 'g1', amountPaise: 10000, note: 'Strings', createdAt: '2026-12-15T05:00:00.000Z', localDate: '2026-12-15' }],
    weekPayments: [{ weekStart: '2026-12-07', status: 'paid', paidAt: '2026-12-14T05:00:00.000Z', paidOfferingPaise: 7000 }],
    meta: []
  };
  return b.build(rows, { appStartDate: '2026-12-05', earningSeq: 3, withdrawalSeq: 1 }, '2026-12-21T10:00:00.000Z');
}

t('a valid backup passes and reports a summary', () => {
  const r = b.validate(good());
  assert.strictEqual(r.ok, true, JSON.stringify(r.errors));
  assert.strictEqual(r.summary.goalCount, 2);
  assert.strictEqual(r.summary.archivedCount, 1);
  assert.strictEqual(r.summary.earningCount, 3);
  assert.strictEqual(r.summary.withdrawalCount, 1);
  assert.strictEqual(r.summary.paidWeekCount, 1);
  assert.strictEqual(r.summary.activeGoalName, 'Headphones');
});
t('round trip: JSON text -> validate keeps every record and relationship', () => {
  const orig = good();
  const r = b.validate(JSON.parse(JSON.stringify(orig)));
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.data.earnings.map((e) => e.id), orig.earnings.map((e) => e.id));
  assert.deepStrictEqual(r.data.weekPayments, orig.weekPayments);
  assert.strictEqual(r.data.settings.appStartDate, '2026-12-05');
  assert.strictEqual(r.data.settings.earningSeq, 3);
});
t('file name contains Dream-Savings and the date', () => {
  assert.strictEqual(b.fileName(new Date(2026, 11, 5)), 'Dream-Savings-Backup-2026-12-05.json');
});
t('not a backup / wrong shapes are rejected', () => {
  [null, 5, 'x', [], {}, { format: 'other' }, { format: b.FORMAT }].forEach((x) => assert.strictEqual(b.validate(x).ok, false));
});
t('newer format version is refused with a clear message', () => {
  const x = good(); x.formatVersion = 99;
  const r = b.validate(x);
  assert.strictEqual(r.ok, false);
  assert.ok(/newer version/.test(r.errors[0]));
});
t('missing sections are rejected', () => {
  ['goals', 'earnings', 'withdrawals', 'weekPayments', 'settings'].forEach((k) => {
    const x = good(); delete x[k];
    assert.strictEqual(b.validate(x).ok, false, 'missing ' + k);
  });
});
function mutate(name, fn) {
  t('rejected: ' + name, () => {
    const x = clone(good()); fn(x);
    const r = b.validate(x);
    assert.strictEqual(r.ok, false, 'should have been rejected');
  });
}
mutate('invalid app start date', (x) => { x.settings.appStartDate = '2026-02-30'; });
mutate('no active goal', (x) => { x.goals[1].status = 'archived'; x.goals[1].archivedAt = '2026-12-22T00:00:00.000Z'; });
mutate('two active goals', (x) => { x.goals[0].status = 'active'; x.goals[0].archivedAt = null; });
mutate('duplicate goal id', (x) => { x.goals[1].id = 'g1'; });
mutate('zero goal target', (x) => { x.goals[0].targetPaise = 0; });
mutate('fractional goal target', (x) => { x.goals[0].targetPaise = 10.5; });
mutate('empty goal name', (x) => { x.goals[0].name = '  '; });
mutate('archived goal without archive date', (x) => { x.goals[0].archivedAt = null; });
mutate('earning points to unknown goal', (x) => { x.earnings[0].goalId = 'nope'; });
mutate('duplicate earning id', (x) => { x.earnings[1].id = x.earnings[0].id; });
mutate('duplicate earning number', (x) => { x.earnings[1].seq = 1; });
mutate('negative earning', (x) => { x.earnings[0].grossPaise = -5; });
mutate('string amount', (x) => { x.earnings[0].grossPaise = '500'; });
mutate('NaN-like amount (null)', (x) => { x.earnings[0].grossPaise = null; });
mutate('offering not 10% of amount', (x) => { x.earnings[0].offeringPaise += 1; x.earnings[0].savingsPaise -= 1; });
mutate('savings not matching amount', (x) => { x.earnings[0].savingsPaise += 100; });
mutate('earning with impossible date', (x) => { x.earnings[0].localDate = '2026-13-40'; });
mutate('earning with bad timestamp', (x) => { x.earnings[0].createdAt = 'yesterday'; });
mutate('withdrawal to unknown goal', (x) => { x.withdrawals[0].goalId = 'nope'; });
mutate('zero withdrawal', (x) => { x.withdrawals[0].amountPaise = 0; });
mutate('withdrawal bigger than the goal savings', (x) => { x.withdrawals[0].amountPaise = 99999999; });
mutate('duplicate withdrawal id', (x) => { x.withdrawals.push(clone(x.withdrawals[0])); });
mutate('payment for a non-Monday', (x) => { x.weekPayments[0].weekStart = '2026-12-08'; });
mutate('duplicate payment week', (x) => { x.weekPayments.push(clone(x.weekPayments[0])); });
mutate('unknown payment status', (x) => { x.weekPayments[0].status = 'maybe'; });

t('a paid week that has no earnings is dropped, not an error (no phantom weeks)', () => {
  const x = good();
  x.weekPayments.push({ weekStart: '2027-03-01', status: 'paid', paidAt: '2027-03-08T00:00:00.000Z', paidOfferingPaise: 100 });
  const r = b.validate(x);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.weekPayments.length, 1);
  assert.strictEqual(r.summary.ignoredPayments, 1);
});
t('unknown extra fields are stripped from the clean copy', () => {
  const x = good(); x.earnings[0].evil = '<script>'; x.goals[0].__proto__x = 1;
  const r = b.validate(x);
  assert.strictEqual(r.ok, true);
  assert.strictEqual('evil' in r.data.earnings[0], false);
});
t('sequence counters are never lower than the highest record number (no future duplicate numbers)', () => {
  const x = good(); x.settings.earningSeq = 0; x.settings.withdrawalSeq = 0;
  const r = b.validate(x);
  assert.strictEqual(r.data.settings.earningSeq, 3);
  assert.strictEqual(r.data.settings.withdrawalSeq, 1);
});
t('completed flag is worked out when missing', () => {
  const x = good(); delete x.goals[0].completed;
  const r = b.validate(x);
  assert.strictEqual(r.data.goals.filter((g) => g.id === 'g1')[0].completed, false);
});

console.log('\nAll ' + passed + ' backup tests passed.');
