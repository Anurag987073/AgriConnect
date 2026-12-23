import test from 'node:test';
import assert from 'node:assert/strict';
import { PERISHABLE_WINDOW_DAYS, REFUND_WINDOW_DAYS, DAY_MS, refundEligibility } from '../../services/refundRules.js';

const now = new Date('2026-12-12T10:00:00Z');
const delivered = (daysAgo, extra = {}) => ({ status: 'delivered', paymentStatus: 'paid', statusAt: { delivered: new Date(now - daysAgo * DAY_MS) }, ...extra });

test('a delivered, paid order can be refunded inside the window', () => {
  assert.equal(refundEligibility(delivered(1), { now }).ok, true);
  assert.equal(refundEligibility(delivered(REFUND_WINDOW_DAYS - 0.1), { now }).ok, true);
});
test('after the window it cannot', () => {
  const r = refundEligibility(delivered(REFUND_WINDOW_DAYS + 1), { now });
  assert.equal(r.ok, false); assert.equal(r.code, 'window_over');
});
test('fresh produce has the shorter window', () => {
  assert.equal(refundEligibility(delivered(PERISHABLE_WINDOW_DAYS - 0.5), { now, perishable: true }).ok, true);
  assert.equal(refundEligibility(delivered(PERISHABLE_WINDOW_DAYS + 0.5), { now, perishable: true }).code, 'window_over');
  assert.equal(refundEligibility(delivered(PERISHABLE_WINDOW_DAYS + 0.5), { now, perishable: false }).ok, true);
});
test('not delivered, not paid, or already requested are refused', () => {
  assert.equal(refundEligibility({ ...delivered(1), status: 'shipped' }, { now }).code, 'not_delivered');
  assert.equal(refundEligibility(delivered(1, { paymentStatus: 'cod' }), { now }).code, 'not_paid');
  assert.equal(refundEligibility(delivered(1, { refund: { status: 'requested' } }), { now }).code, 'already_requested');
  assert.equal(refundEligibility(delivered(1, { refund: { status: 'none' } }), { now }).ok, true);
});
