const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// Load buildSchemaBaseSalary from the hydrate script without running it.
const src = fs.readFileSync('scripts/hydrate-job-static-fallbacks.js', 'utf8');
const start = src.indexOf('function buildSchemaBaseSalary');
const end = src.indexOf('function resolveCurrentStage');
const salary = new Function(`${src.slice(start, end)}; return buildSchemaBaseSalary;`)();
const range = (text) => {
  const v = salary(text) && salary(text).value;
  return v ? (v.value !== undefined ? [v.value, v.unitText] : [v.minValue, v.maxValue, v.unitText]) : null;
};

test('pay levels are not read as rupees', () => {
  assert.deepEqual(range('Pay Level 10 (Rs.56,100 - Rs.1,77,500)'), [56100, 177500, 'MONTH']);
  assert.deepEqual(range('Pay Matrix Level-1 (Rs.18,000 - Rs.56,900)'), [18000, 56900, 'MONTH']);
  assert.deepEqual(range('Level-6 (Rs.35,400 – Rs.1,12,400)'), [35400, 112400, 'MONTH']);
  assert.deepEqual(range('FPL-2 (Rs.19,900-63,200) to FPL-6 (Rs.35,400-1,12,400)'), [19900, 112400, 'MONTH']);
});

test('grade pay, lakh figures and text with no amount are left out', () => {
  assert.deepEqual(range('Rs. 5,200-20,200 + Grade Pay Rs. 2,000 (Group C)'), [5200, 20200, 'MONTH']);
  assert.deepEqual(range('₹40,000 – ₹1,40,000 (CTC ₹13 Lakh approx.)'), [40000, 140000, 'MONTH']);
  assert.equal(range('Equivalent to Pay Level 4 of 7th CPC'), null);
  assert.equal(range('Pay Level 6 (Grade Pay Rs. 4,200)'), null);
  assert.equal(range('As per NTPC Advertisement No. 09/2026'), null);
});

test('single amounts and daily wages', () => {
  assert.deepEqual(range('Rs.16,650 per month (Stipend)'), [16650, 'MONTH']);
  assert.deepEqual(range('₹810 per day'), [810, 'DAY']);
  assert.deepEqual(range('Rs. 48480 - 85920'), [48480, 85920, 'MONTH']);
});
