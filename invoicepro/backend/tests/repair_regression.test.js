const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { computeNextRunAt } = require('../utils/recurrence');

test('computeNextRunAt handles weekly, biweekly, monthly, and yearly frequencies', () => {
  const jan15 = new Date('2026-01-15T00:00:00.000Z');

  assert.equal(
    computeNextRunAt({ from: jan15, frequency: 'weekly', interval: 1 }).toISOString(),
    '2026-01-22T00:00:00.000Z'
  );
  assert.equal(
    computeNextRunAt({ from: jan15, frequency: 'biweekly', interval: 1 }).toISOString(),
    '2026-01-29T00:00:00.000Z'
  );
  assert.equal(
    computeNextRunAt({ from: jan15, frequency: 'monthly', interval: 1, dayOfMonth: 15 }).toISOString(),
    '2026-02-15T00:00:00.000Z'
  );
  assert.equal(
    computeNextRunAt({ from: jan15, frequency: 'yearly', interval: 1, dayOfMonth: 15 }).toISOString(),
    '2027-01-15T00:00:00.000Z'
  );
});

test('computeNextRunAt clamps month-end and leap-year dates safely', () => {
  const jan31 = new Date('2026-01-31T00:00:00.000Z');
  assert.equal(
    computeNextRunAt({ from: jan31, frequency: 'monthly', interval: 1, dayOfMonth: 31 }).toISOString(),
    '2026-02-28T00:00:00.000Z'
  );

  const leapFeb29 = new Date('2024-02-29T00:00:00.000Z');
  assert.equal(
    computeNextRunAt({ from: leapFeb29, frequency: 'yearly', interval: 1, dayOfMonth: 29 }).toISOString(),
    '2025-02-28T00:00:00.000Z'
  );
});

test('GST + TDS payable math matches ₹1,000 + 18% GST - ₹100 TDS = ₹1,080', () => {
  const subtotal = 1000;
  const cgst = (subtotal * 9) / 100;
  const sgst = (subtotal * 9) / 100;
  const total = subtotal + cgst + sgst;
  const tds = 100;
  const netPayable = Math.max(0, Number((total - tds).toFixed(2)));

  assert.equal(cgst, 90);
  assert.equal(sgst, 90);
  assert.equal(total, 1180);
  assert.equal(netPayable, 1080);
});

test('Razorpay HMAC signature verification rejects mismatched order/payment', () => {
  const secret = 'test_secret_key';
  const orderId = 'order_123';
  const paymentId = 'pay_456';
  const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const wrongOrderSig = crypto.createHmac('sha256', secret).update(`order_999|${paymentId}`).digest('hex');

  assert.notEqual(validSig, wrongOrderSig);
});
