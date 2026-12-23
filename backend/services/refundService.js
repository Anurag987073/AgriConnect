import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { isProduce } from './marketRules.js';
import { REFUND_ERRORS, refundEligibility } from './refundRules.js';

const noRefundYet = { $or: [{ 'refund.status': { $exists: false } }, { 'refund.status': 'none' }] };

// Fresh produce has the shorter window. One query for all the products of the given orders.
export async function perishableByOrder(orders) {
  const ids = [...new Set(orders.flatMap((o) => o.lines.map((l) => String(l.product))))];
  if (!ids.length) return new Map();
  const cats = new Map((await Product.find({ _id: { $in: ids } }).select('category')).map((p) => [String(p._id), p.category]));
  return new Map(orders.map((o) => [String(o._id), o.lines.some((l) => isProduce(cats.get(String(l.product))))]));
}

export async function requestRefund(order, { reason, details }) {
  const perishable = (await perishableByOrder([order])).get(String(order._id));
  const check = refundEligibility(order, { perishable });
  if (!check.ok) throw new ApiError(409, REFUND_ERRORS[check.code]);
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: 'delivered', paymentStatus: 'paid', ...noRefundYet },
    { 'refund.status': 'requested', 'refund.reason': reason, 'refund.details': details || undefined, 'refund.requestedAt': new Date() }, { new: true });
  if (!updated) throw new ApiError(409, REFUND_ERRORS.already_requested);
  return updated;
}

// Approve or reject a request. Approving puts the order in the "refund due" list: the money is returned by the site team
// (online payments) or by the seller (cash on delivery). A rejected request can be overturned by an admin.
export async function decideRefund(orderId, decision, { note, by }) {
  if (decision === 'reject' && !note) throw new ApiError(422, 'Give a reason so the buyer understands the decision');
  const from = by === 'admin' ? ['requested', 'rejected'] : ['requested'];
  const patch = { 'refund.status': decision === 'approve' ? 'approved' : 'rejected', 'refund.decidedAt': new Date(), 'refund.decidedBy': by, 'refund.note': note || undefined };
  if (decision === 'approve') patch.paymentStatus = 'refund_due';
  const updated = await Order.findOneAndUpdate({ _id: orderId, 'refund.status': { $in: from }, paymentStatus: 'paid' }, patch, { new: true });
  if (!updated) throw new ApiError(409, 'There is no open refund request to decide on this order');
  return updated;
}

// Money has gone back to the buyer. Works for approved refunds and for paid orders cancelled before delivery.
export async function markRefunded(orderId, { reference, only }) {
  const filter = { _id: orderId, paymentStatus: 'refund_due', ...(only?.paymentMethod && { paymentMethod: only.paymentMethod }), ...(only?.seller && { seller: only.seller }) };
  const updated = await Order.findOneAndUpdate(filter, { paymentStatus: 'refunded', 'refund.status': 'refunded', 'refund.reference': reference, 'refund.refundedAt': new Date() }, { new: true });
  if (!updated) throw new ApiError(404, 'No refund is due for this order');
  return updated;
}
