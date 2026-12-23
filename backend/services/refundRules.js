// Refund policy as code, so the rules shown on the Refund Policy page and the rules the server enforces are the same.
// Change the numbers here (and the wording in frontend/src/i18n) if your policy differs.

export const REFUND_WINDOW_DAYS = 7;          // seeds, fertilizers, equipment, other inputs
export const PERISHABLE_WINDOW_DAYS = 2;      // fresh produce (vegetables, fruit, grain sold as produce)
export const SELLER_RESPONSE_DAYS = 3;        // after this the admin may decide
export const REFUND_REASONS = ['damaged', 'wrong_item', 'not_as_described', 'quality', 'other'];
export const DAY_MS = 86400000;

export const windowDays = (perishable) => (perishable ? PERISHABLE_WINDOW_DAYS : REFUND_WINDOW_DAYS);

// Can the buyer ask for a refund on this order right now? Returns { ok } or { ok:false, code }.
export function refundEligibility(order, { perishable = false, now = new Date() } = {}) {
  if (order.status !== 'delivered') return { ok: false, code: 'not_delivered' };
  if (order.paymentStatus !== 'paid') return { ok: false, code: 'not_paid' };           // cancelled-and-paid orders already follow the refund_due path
  const r = order.refund?.status;
  if (r && r !== 'none') return { ok: false, code: 'already_requested' };
  const deliveredAt = order.statusAt?.delivered;
  if (!deliveredAt) return { ok: false, code: 'not_delivered' };
  const deadline = new Date(new Date(deliveredAt).getTime() + windowDays(perishable) * DAY_MS);
  if (now > deadline) return { ok: false, code: 'window_over', deadline };
  return { ok: true, deadline };
}

export const REFUND_ERRORS = {
  not_delivered: 'A refund can be requested only after the order is delivered. Before that, cancel the order instead',
  not_paid: 'This order has no completed payment to refund',
  already_requested: 'A refund was already requested for this order',
  window_over: 'The refund window for this order is over',
};

// Seller (or admin) decisions and what each does to the order.
export const REFUND_DECISIONS = ['approve', 'reject'];
export const canDecide = (order) => order.refund?.status === 'requested';
