// Run with:  node tests/weeks.test.js
const assert = require('assert');
const w = require('../js/weeks.js');
const m = require('../js/money.js');

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok  -', name); }

function entry(day, gross, seq, time) {
  const s = m.splitEarnings(gross);
  return {
    id: 'e' + seq, seq, goalId: 'g1', createdAt: day + 'T' + (time || '10:00:00') + '.000Z', localDate: day,
    grossPaise: gross, offeringPaise: s.offeringPaise, savingsPaise: s.savingsPaise
  };
}

t('known weekdays (Mon–Sun) are correct', () => {
  assert.strictEqual(w.mondayOf('2026-12-07'), '2026-12-07'); // Monday
  assert.strictEqual(w.mondayOf('2026-12-13'), '2026-12-07'); // Sunday belongs to the week that started Monday 7th
  assert.strictEqual(w.mondayOf('2026-12-14'), '2026-12-14'); // next Monday starts a new week
  assert.strictEqual(w.mondayOf('2026-12-05'), '2026-11-30'); // Saturday
  assert.strictEqual(w.sundayOf('2026-12-09'), '2026-12-13');
  assert.strictEqual(w.isMonday('2026-12-07'), true);
  assert.strictEqual(w.isMonday('2026-12-08'), false);
});
t('first Monday on/after app start', () => {
  assert.strictEqual(w.firstMonday('2026-12-05'), '2026-12-07'); // Saturday start
  assert.strictEqual(w.firstMonday('2026-12-06'), '2026-12-07'); // Sunday start
  assert.strictEqual(w.firstMonday('2026-12-07'), '2026-12-07'); // Monday start
  assert.strictEqual(w.firstMonday('2026-12-08'), '2026-12-14'); // Tuesday start
});
t('week numbers: opening days = 0, first Monday = 1, then 2, 3 …', () => {
  assert.strictEqual(w.weekNumber('2026-11-30', '2026-12-05'), 0);
  assert.strictEqual(w.weekNumber('2026-12-07', '2026-12-05'), 1);
  assert.strictEqual(w.weekNumber('2026-12-14', '2026-12-05'), 2);
  assert.strictEqual(w.weekNumber('2027-01-04', '2026-12-05'), 5);
});
t('month and year boundaries', () => {
  assert.strictEqual(w.mondayOf('2027-01-01'), '2026-12-28'); // Friday
  assert.strictEqual(w.sundayOf('2026-12-28'), '2027-01-03');
  assert.strictEqual(w.rangeLabel('2026-12-07', '2026-12-13'), '7 – 13 Dec 2026');
  assert.strictEqual(w.rangeLabel('2026-11-30', '2026-12-06'), '30 Nov – 6 Dec 2026');        // crosses a month
  assert.strictEqual(w.rangeLabel('2026-12-28', '2027-01-03'), '28 Dec 2026 – 3 Jan 2027');   // crosses a year: year on both ends
  assert.strictEqual(w.rangeLabel('2025-12-29', '2026-01-04'), '29 Dec 2025 – 4 Jan 2026');
  assert.strictEqual(w.rangeLabel('2026-12-05', '2026-12-06'), '5 – 6 Dec 2026');
});
t('leap day and invalid dates', () => {
  assert.strictEqual(w.isValidDate('2028-02-29'), true);
  assert.strictEqual(w.isValidDate('2027-02-29'), false);
  assert.strictEqual(w.isValidDate('2026-13-01'), false);
  assert.strictEqual(w.isValidDate('2026-1-1'), false);
  assert.strictEqual(w.isValidDate(null), false);
  assert.strictEqual(w.mondayOf('2028-02-29'), '2028-02-28');
});
t('Monday–Sunday grouping: Sunday joins its own week, next Monday starts a new one', () => {
  const es = [
    entry('2026-12-07', 50000, 1), // Mon
    entry('2026-12-13', 20000, 2), // Sun (same week)
    entry('2026-12-14', 10000, 3)  // Mon (new week)
  ];
  const weeks = w.buildWeeks(es, '2026-12-05', {});
  assert.strictEqual(weeks.length, 2);
  assert.strictEqual(weeks[0].key, '2026-12-14'); // newest first
  assert.strictEqual(weeks[0].weekNumber, 2);
  assert.strictEqual(weeks[0].offeringPaise, 1000);
  assert.strictEqual(weeks[1].key, '2026-12-07');
  assert.strictEqual(weeks[1].weekNumber, 1);
  assert.strictEqual(weeks[1].count, 2);
  assert.strictEqual(weeks[1].grossPaise, 70000);
  assert.strictEqual(weeks[1].offeringPaise, 7000); // exactly 10% of ₹700
});
t('no empty weeks: gaps between weeks are not listed', () => {
  const es = [entry('2026-12-07', 10000, 1), entry('2026-12-28', 10000, 2)];
  const weeks = w.buildWeeks(es, '2026-12-05', {});
  assert.deepStrictEqual(weeks.map((x) => x.weekNumber), [4, 1]);
  assert.strictEqual(w.buildWeeks([], '2026-12-05', {}).length, 0);
});
t('opening days before Week 1 become Week 0 and keep the real start date', () => {
  const weeks = w.buildWeeks([entry('2026-12-05', 50000, 1), entry('2026-12-06', 10000, 2)], '2026-12-05', {});
  assert.strictEqual(weeks.length, 1);
  assert.strictEqual(weeks[0].weekNumber, 0);
  assert.strictEqual(weeks[0].rangeLabel, '5 – 6 Dec 2026');
  assert.strictEqual(weeks[0].offeringPaise, 6000);
});
t('unpaid weeks are never combined; payment statuses are independent', () => {
  const es = [entry('2026-12-07', 10000, 1), entry('2026-12-14', 20000, 2), entry('2026-12-21', 30000, 3)];
  const pay = { '2026-12-14': { weekStart: '2026-12-14', status: 'paid', paidAt: '2026-12-20T10:00:00.000Z', paidOfferingPaise: 2000 } };
  const weeks = w.buildWeeks(es, '2026-12-05', pay);
  assert.deepStrictEqual(weeks.map((x) => x.status), ['pending', 'paid', 'pending']);
  assert.deepStrictEqual(weeks.map((x) => x.offeringPaise), [3000, 2000, 1000]); // separate records, not 4000
  const s = w.summarize(weeks);
  assert.strictEqual(s.pendingPaise, 4000);
  assert.strictEqual(s.paidPaise, 2000);
  assert.strictEqual(s.pendingCount, 2);
  assert.strictEqual(s.paidCount, 1);
  assert.strictEqual(s.totalPaise, s.pendingPaise + s.paidPaise);
});
t('extra earnings after a week was paid: same week, still Paid, change is visible', () => {
  const es = [entry('2026-12-07', 50000, 1), entry('2026-12-13', 20000, 2, '18:00:00')]; // ₹500 + Sunday ₹200
  const paidWhenOffering = 5000; // paid ₹50 before the Sunday entry
  const weeks = w.buildWeeks(es, '2026-12-05', { '2026-12-07': { weekStart: '2026-12-07', status: 'paid', paidAt: 'x', paidOfferingPaise: paidWhenOffering } });
  assert.strictEqual(weeks.length, 1);
  assert.strictEqual(weeks[0].status, 'paid');
  assert.strictEqual(weeks[0].offeringPaise, 7000);
  assert.strictEqual(weeks[0].changedSincePaid, true);
  assert.strictEqual(weeks[0].changeDeltaPaise, 2000);
});
t('paid week with unchanged amount shows no change', () => {
  const weeks = w.buildWeeks([entry('2026-12-07', 50000, 1)], '2026-12-05', { '2026-12-07': { weekStart: '2026-12-07', status: 'paid', paidAt: 'x', paidOfferingPaise: 5000 } });
  assert.strictEqual(weeks[0].changedSincePaid, false);
});
t('deleting the last entry of a week removes the week; other weeks keep status', () => {
  const pay = {
    '2026-12-07': { weekStart: '2026-12-07', status: 'paid', paidAt: 'x', paidOfferingPaise: 1000 },
    '2026-12-14': { weekStart: '2026-12-14', status: 'paid', paidAt: 'x', paidOfferingPaise: 2000 }
  };
  const es = [entry('2026-12-07', 10000, 1), entry('2026-12-14', 20000, 2)];
  const after = es.filter((e) => e.id !== 'e2');
  assert.deepStrictEqual(Object.keys(w.weekKeys(after)), ['2026-12-07']);
  const weeks = w.buildWeeks(after, '2026-12-05', pay); // payment record for the empty week is ignored
  assert.strictEqual(weeks.length, 1);
  assert.strictEqual(weeks[0].status, 'paid');
});
t('editing an entry changes its week offering immediately (derived, never stale)', () => {
  const e1 = entry('2026-12-07', 10000, 1);
  assert.strictEqual(w.buildWeeks([e1], '2026-12-05', {})[0].offeringPaise, 1000);
  const edited = Object.assign({}, e1, { grossPaise: 30000, offeringPaise: 3000, savingsPaise: 27000 });
  assert.strictEqual(w.buildWeeks([edited], '2026-12-05', {})[0].offeringPaise, 3000);
});
t('sum of all week offerings equals the sum of every entry offering', () => {
  const es = [];
  for (let i = 0; i < 60; i++) {
    const day = w.toStr(w.parseDay('2026-12-05') + i * 2);
    es.push(entry(day, 100 + ((i * 7919) % 90000), i + 1));
  }
  const weeks = w.buildWeeks(es, '2026-12-05', {});
  const entryTotal = es.reduce((a, e) => a + e.offeringPaise, 0);
  assert.strictEqual(w.summarize(weeks).totalPaise, entryTotal);
  assert.strictEqual(weeks.reduce((a, x) => a + x.count, 0), es.length); // every entry in exactly one week
});

console.log('\nAll ' + passed + ' week tests passed.');
