// Run with:  node tests/money.test.js
const assert = require('assert');
const m = require('../js/money.js');

let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok  -', name); }

t('₹500 -> ₹50 offering + ₹450 savings', () => {
  assert.deepStrictEqual(m.splitEarnings(50000), { offeringPaise: 5000, savingsPaise: 45000 });
});
t('₹200 -> ₹20 + ₹180', () => {
  assert.deepStrictEqual(m.splitEarnings(20000), { offeringPaise: 2000, savingsPaise: 18000 });
});
t('split always sums to gross (every amount up to ₹500.00 in paise)', () => {
  for (let g = 1; g <= 50000; g++) {
    const s = m.splitEarnings(g);
    assert.strictEqual(s.offeringPaise + s.savingsPaise, g);
    assert.ok(Number.isInteger(s.offeringPaise) && Number.isInteger(s.savingsPaise));
  }
});
t('awkward amounts round half-up without drift (₹0.05, ₹33.33, ₹99.99, ₹0.01)', () => {
  assert.deepStrictEqual(m.splitEarnings(5), { offeringPaise: 1, savingsPaise: 4 });
  assert.deepStrictEqual(m.splitEarnings(3333), { offeringPaise: 333, savingsPaise: 3000 });
  assert.deepStrictEqual(m.splitEarnings(9999), { offeringPaise: 1000, savingsPaise: 8999 });
  assert.deepStrictEqual(m.splitEarnings(1), { offeringPaise: 0, savingsPaise: 1 });
});
t('summing many entries is exact (1000 x ₹0.10 = ₹100.00)', () => {
  let sum = 0; for (let i = 0; i < 1000; i++) sum += m.splitEarnings(10).savingsPaise + m.splitEarnings(10).offeringPaise;
  assert.strictEqual(sum, 10000);
});
t('parseRupees valid inputs', () => {
  assert.strictEqual(m.parseRupees('500').paise, 50000);
  assert.strictEqual(m.parseRupees('250.5').paise, 25050);
  assert.strictEqual(m.parseRupees('0.10').paise, 10);
  assert.strictEqual(m.parseRupees('.5').paise, 50);
  assert.strictEqual(m.parseRupees('19.99').paise, 1999);
  assert.strictEqual(m.parseRupees('₹ 300').paise, 30000);
  assert.strictEqual(m.parseRupees('1000000').paise, 100000000);
});
t('parseRupees rejects bad inputs', () => {
  ['', '   ', '0', '0.00', 'abc', '12.345', '1,000', '-5', '1e3', '1.2.3', '1000001', '99999999999'].forEach((s) => {
    assert.strictEqual(m.parseRupees(s).ok, false, 'should reject "' + s + '"');
  });
});
t('formatPaise uses Indian grouping', () => {
  assert.strictEqual(m.formatPaise(0), '₹0');
  assert.strictEqual(m.formatPaise(45000), '₹450');
  assert.strictEqual(m.formatPaise(6000000), '₹60,000');
  assert.strictEqual(m.formatPaise(12345678900), '₹12,34,56,789');
  assert.strictEqual(m.formatPaise(10050), '₹100.50');
  assert.strictEqual(m.formatPaise(5), '₹0.05');
  assert.strictEqual(m.formatPaise(100000, { fixed: true }), '₹1,000.00');
});
t('toInputValue', () => {
  assert.strictEqual(m.toInputValue(50000), '500');
  assert.strictEqual(m.toInputValue(25050), '250.50');
  assert.strictEqual(m.toInputValue(5), '0.05');
});
t('progress is floored, exactly 2 decimals, capped at 100.00%', () => {
  const target = 6000000;
  assert.strictEqual(m.formatBp(m.progressBp(0, target)), '0.00');
  assert.strictEqual(m.formatBp(m.progressBp(45000, target)), '0.75');
  assert.strictEqual(m.formatBp(m.progressBp(3000000, target)), '50.00');
  assert.strictEqual(m.formatBp(m.progressBp(5999999, target)), '99.99'); // never rounds up to 100 early
  assert.strictEqual(m.formatBp(m.progressBp(6000000, target)), '100.00');
  assert.strictEqual(m.formatBp(m.progressBp(9000000, target)), '100.00'); // capped
  assert.strictEqual(m.formatBp(m.progressBp(100, 0)), '0.00');
  assert.strictEqual(m.formatBp(7), '0.07');
});

console.log('\nAll ' + passed + ' test groups passed.');
