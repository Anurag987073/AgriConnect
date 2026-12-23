import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Farm } from '../models/Farm.js';
import { Product, publicProduct } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { Crop } from '../models/Crop.js';
import { Payout } from '../models/Payout.js';
import { Rental, RentalBooking } from '../models/Rental.js';
import { Review } from '../models/Review.js';
import { Notification } from '../models/Notification.js';
import { DiseaseCheck } from '../models/DiseaseCheck.js';
import { KycDocument } from '../models/KycDocument.js';
import { effectiveKycStatus, missingDocs } from '../services/kycRules.js';
import { LICENCE_REQUIRED } from '../services/marketRules.js';
import { accessFor } from '../services/adminAccess.js';
import { EARNING_STATUSES } from '../services/rentalService.js';
import { owedPaise } from '../services/payoutService.js';
import { notify } from '../services/notify.js';
import { decideRefund, markRefunded } from '../services/refundService.js';
import { commissionPaise, isProduce, sellerLink } from '../services/marketRules.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const overview = asyncHandler(async (req, res) => {
  const [byRole, blocked, farms, crops, pendingProducts, pendingSellers] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.countDocuments({ isActive: false }),
    Farm.countDocuments(), Crop.countDocuments(),
    Product.countDocuments({ status: 'pending' }),
    User.countDocuments({ role: { $in: ['farmer', 'vendor'] }, 'kyc.status': 'pending' }),
  ]);
  const n = Object.fromEntries(byRole.map((g) => [g._id, g.n]));
  const users = byRole.reduce((sum, g) => sum + g.n, 0);
  res.json({ success: true, data: { users, farmers: n.farmer || 0, sellers: n.vendor || 0, customers: n.customer || 0, admins: n.admin || 0, blocked, farms, crops, pendingProducts, pendingSellers } });
});

const USER_ROLES = ['farmer', 'vendor', 'customer', 'admin'];
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Search and filter every account. Each row says whether THIS admin may block or delete it, so the screen never offers a button that would be refused.
export const listUsers = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = 25;
  const filter = {};
  if (USER_ROLES.includes(req.query.role)) filter.role = req.query.role;
  if (req.query.status === 'blocked') filter.isActive = false;
  else if (req.query.status === 'active') filter.isActive = true;
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q) { const rx = { $regex: escapeRegex(q), $options: 'i' }; filter.$or = [{ name: rx }, { email: rx }, { phone: rx }]; }
  const [items, total, byRole, blocked] = await Promise.all([
    User.find(filter).sort({ isMainAdmin: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.countDocuments({ isActive: false }),
  ]);
  const counts = { all: 0, blocked }; for (const g of byRole) { counts[g._id] = g.n; counts.all += g.n; }
  res.json({ success: true, data: {
    users: items.map((u) => ({
      id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, district: u.district, state: u.state, shopName: u.seller?.shopName,
      isActive: u.isActive, isMainAdmin: Boolean(u.isMainAdmin), createdAt: u.createdAt, ...accessFor(req.user, u),
    })),
    page, pages: Math.max(1, Math.ceil(total / limit)), total, counts, canManageAdmins: Boolean(req.user.isMainAdmin && env.allowExtraAdmins),
  } });
});

// Restricted provisioning: only the main admin can add another admin. Public signup can never do this.
export const createAdmin = asyncHandler(async (req, res) => {
  // Only one administrator account is kept. Turn ALLOW_EXTRA_ADMINS=true on deliberately to let the main admin add more.
  if (!env.allowExtraAdmins) throw new ApiError(403, 'Admin registration is disabled. Only one admin account is allowed');
  if (!req.user.isMainAdmin) throw new ApiError(403, 'Only the main admin can add another admin');
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw new ApiError(409, 'An account with this email already exists');
  const user = await User.create({ name, email, password, role: 'admin', createdBy: req.user._id });
  res.status(201).json({ success: true, data: { user: user.toSafeObject() } });
});

function assertCan(actor, target, what) {
  if (accessFor(actor, target)[what]) return;
  if (String(actor._id) === String(target._id)) throw new ApiError(403, 'You cannot do this to your own account');
  if (target.isMainAdmin) throw new ApiError(403, 'The main admin cannot be blocked or deleted');
  throw new ApiError(403, 'Only the main admin can manage other admins');
}

// Block or unblock any account the admin is allowed to manage. Blocking ends that person's sessions at once.
export const setUserStatus = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new ApiError(404, 'Account not found');
  assertCan(req.user, target, 'canBlock');
  const active = req.body.active;
  await User.updateOne({ _id: target._id }, { isActive: active, ...(active ? {} : { $inc: { tokenVersion: 1 } }) });
  res.json({ success: true, data: { id: target._id, isActive: active } });
});

const OPEN_ORDER = ['awaiting_payment', 'placed', 'confirmed', 'shipped'];

// Deletes the account and the personal data that hangs off it (farms, crops, listings, equipment, notifications, reviews).
// Orders and payout records stay: they are financial history the other party still needs.
export const deleteUser = asyncHandler(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw new ApiError(404, 'Account not found');
  assertCan(req.user, target, 'canDelete');
  const id = target._id;
  if (target.role !== 'admin') {
    const party = { $or: [{ buyer: id }, { seller: id }] };
    if (await Order.exists({ $and: [party, { $or: [{ status: { $in: OPEN_ORDER } }, { paymentStatus: 'refund_due' }] }] })) {
      throw new ApiError(409, 'This account still has orders or refunds in progress. Block it for now, and delete it after they are finished');
    }
    if (await RentalBooking.exists({ $or: [{ owner: id }, { renter: id }], status: { $in: ['requested', 'confirmed', 'handed_over'] } })) {
      throw new ApiError(409, 'This account still has equipment bookings in progress. Block it for now, and delete it after they are finished');
    }
    if ((await owedPaise(id)) > 0) throw new ApiError(409, 'This seller is still owed money. Record the payout first, then delete the account');
    if (await RentalBooking.exists({ renter: id, paymentStatus: 'refund_due' })) throw new ApiError(409, 'A rent refund is still due to this account. Refund it first, then delete the account');
    await Promise.all([
      Farm.deleteMany({ owner: id }), Crop.deleteMany({ owner: id }), DiseaseCheck.deleteMany({ owner: id }),
      Notification.deleteMany({ user: id }), KycDocument.deleteMany({ user: id }), Rental.deleteMany({ owner: id }), RentalBooking.deleteMany({ $or: [{ owner: id }, { renter: id }] }),
      Product.deleteMany({ seller: id }), Review.deleteMany({ $or: [{ seller: id }, { buyer: id }] }),
    ]);
  }
  await Notification.deleteMany({ user: id });
  await target.deleteOne();
  res.json({ success: true, data: { id } });
});

export const listProductsForReview = asyncHandler(async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const items = await Product.find({ status }).sort({ createdAt: -1 }).limit(100).populate('seller', 'name email phone seller.shopName seller.verification');
  res.json({ success: true, data: items.map((p) => ({ ...publicProduct(p), status: p.status, seller: { name: p.seller?.name, email: p.seller?.email, phone: p.seller?.phone, shopName: p.seller?.seller?.shopName, verification: p.seller?.seller?.verification } })) });
});

export const reviewProduct = asyncHandler(async (req, res) => {
  const { decision, reason } = req.body;
  if (decision === 'reject' && !reason) throw new ApiError(422, 'Give a reason so the seller can fix the listing');
  const p = await Product.findOneAndUpdate({ _id: req.params.id, status: { $in: ['pending', 'approved', 'rejected'] } },
    decision === 'approve' ? { status: 'approved', approvedAt: new Date(), takenDown: false, $unset: { rejectionReason: 1 } } : { status: 'rejected', takenDown: true, rejectionReason: reason }, { new: true });
  if (!p) throw new ApiError(404, 'Product not found');
  const role = (await User.findById(p.seller).select('role'))?.role;
  const link = sellerLink(role, '/seller/products', isProduce(p.category) ? '/sell-produce' : '/my-products');
  if (decision === 'approve') notify(p.seller, 'product_approved', 'Product approved', `"${p.name}" is now live in the marketplace`, link);
  else notify(p.seller, 'product_rejected', 'Product rejected', `"${p.name}": ${reason}`, link);
  res.json({ success: true, data: { id: p._id, status: p.status } });
});

// ---- order refunds: requests to decide and approved refunds waiting for the money to go back ----
const refundRow = (o) => ({ id: o._id, createdAt: o.createdAt, total: o.totalPaise / 100, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, razorpayPaymentId: o.razorpayPaymentId,
  buyer: o.buyer ? { name: o.buyer.name, phone: o.buyer.phone } : { name: 'Deleted user' }, seller: o.seller?.name || 'Deleted user', orderStatus: o.status,
  refund: o.refund?.status && o.refund.status !== 'none' ? { status: o.refund.status, reason: o.refund.reason, details: o.refund.details, requestedAt: o.refund.requestedAt, decidedBy: o.refund.decidedBy, note: o.refund.note } : { status: 'none' } });

export const listRefunds = asyncHandler(async (req, res) => {
  const tab = ['requested', 'due', 'done'].includes(req.query.tab) ? req.query.tab : 'requested';
  const filter = tab === 'requested' ? { 'refund.status': { $in: ['requested', 'rejected'] }, paymentStatus: 'paid' }
    : tab === 'due' ? { paymentStatus: 'refund_due' } : { paymentStatus: 'refunded' };
  const items = await Order.find(filter).sort({ updatedAt: -1 }).limit(100).populate('buyer', 'name phone').populate('seller', 'name');
  res.json({ success: true, data: items.map(refundRow) });
});

// The admin can decide a request the seller has not answered, or overturn a rejection.
export const adminDecideRefund = asyncHandler(async (req, res) => {
  const o = await decideRefund(req.params.id, req.body.decision, { note: req.body.note, by: 'admin' });
  const tag = `#${String(o._id).slice(-6).toUpperCase()}`;
  notify(o.buyer, 'order_update', req.body.decision === 'approve' ? 'Refund approved' : 'Refund request rejected', `Order ${tag}${req.body.note ? `: ${req.body.note}` : ''}`, '/my-orders');
  notify(o.seller, 'order_update', 'Refund decided by admin', `Order ${tag}: ${req.body.decision === 'approve' ? 'approved' : 'rejected'}`, '/seller/orders');
  res.json({ success: true, data: { id: o._id, paymentStatus: o.paymentStatus } });
});

// The admin returned the money (Razorpay dashboard refund or bank transfer); this closes it and tells the buyer.
export const orderRefunded = asyncHandler(async (req, res) => {
  const o = await markRefunded(req.params.id, { reference: req.body.reference });
  notify(o.buyer, 'order_update', 'Refund sent', `Order #${String(o._id).slice(-6).toUpperCase()}: Rs ${(o.totalPaise / 100).toFixed(2)} returned. Reference: ${req.body.reference}`, '/my-orders');
  res.json({ success: true, data: { id: o._id, paymentStatus: o.paymentStatus } });
});

export const listAllOrders = asyncHandler(async (req, res) => {
  const items = await Order.find().sort({ createdAt: -1 }).limit(100).populate('buyer', 'name').populate('seller', 'name');
  res.json({ success: true, data: items.map((o) => ({ id: o._id, createdAt: o.createdAt, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, total: o.totalPaise / 100, buyer: o.buyer?.name || 'Deleted user', seller: o.seller?.name || 'Deleted user', razorpayPaymentId: o.razorpayPaymentId })) });
});

// ---- sellers ----
export const listSellers = asyncHandler(async (req, res) => {
  const items = await User.find({ role: 'vendor' }).sort({ createdAt: -1 }).limit(200);
  const ids = items.map((u) => u._id);
  const [paid, rent, out] = await Promise.all([
    Order.aggregate([{ $match: { seller: { $in: ids }, status: { $in: ['placed', 'confirmed', 'shipped', 'delivered'] }, paymentStatus: 'paid' } }, { $group: { _id: '$seller', t: { $sum: '$totalPaise' } } }]),
    RentalBooking.aggregate([{ $match: { owner: { $in: ids }, paymentMethod: 'online', paymentStatus: 'paid', status: { $in: EARNING_STATUSES } } }, { $group: { _id: '$owner', t: { $sum: '$amountPaise' } } }]),
    Payout.aggregate([{ $match: { seller: { $in: ids } } }, { $group: { _id: '$seller', t: { $sum: '$amountPaise' } } }]),
  ]);
  const paidMap = new Map(paid.map((g) => [String(g._id), g.t]));
  for (const g of rent) paidMap.set(String(g._id), (paidMap.get(String(g._id)) || 0) + g.t);
  const outMap = new Map(out.map((g) => [String(g._id), g.t]));
  res.json({ success: true, data: items.map((u) => {
    const gross = paidMap.get(String(u._id)) || 0; const net = gross - commissionPaise(gross);
    return { ...u.toSafeObject(), isActive: u.isActive, createdAt: u.createdAt, pendingPayout: Math.max(0, net - (outMap.get(String(u._id)) || 0)) / 100 };
  }) });
});

export const reviewSeller = asyncHandler(async (req, res) => {
  const { decision, note } = req.body;
  if (['reject', 'suspend'].includes(decision) && !note) throw new ApiError(422, 'Give a reason');
  const u = await User.findOne({ _id: req.params.id, role: 'vendor' });
  if (!u) throw new ApiError(404, 'Seller not found');
  // Verifying or rejecting a person now happens only in the Verifications queue (/api/admin/kyc), where the uploaded documents are checked.
  if (decision === 'suspend') { u.isActive = false; u.tokenVersion = (u.tokenVersion || 0) + 1; }   // ends their sessions immediately
  else u.isActive = true;
  await u.save();
  res.json({ success: true, data: { id: u._id, isActive: u.isActive, verification: u.seller?.verification } });
});

// Records money the admin already paid to the seller outside the app. Capped at what the seller is actually owed.
export const recordPayout = asyncHandler(async (req, res) => {
  const seller = await User.findOne({ _id: req.params.id, role: { $in: ['vendor', 'farmer'] } });   // farmers can be owed online equipment rent
  if (!seller) throw new ApiError(404, 'Seller not found');
  const amountPaise = Math.round(Number(req.body.amount) * 100);
  const owed = await owedPaise(seller._id);
  if (amountPaise > owed) throw new ApiError(422, `This seller is owed only Rs ${(Math.max(0, owed) / 100).toFixed(2)}`);
  const p = await Payout.create({ seller: seller._id, amountPaise, reference: req.body.reference, note: req.body.note, recordedBy: req.user._id });
  notify(seller._id, 'payout', 'Payout sent', `Rs ${(amountPaise / 100).toFixed(2)}, ref ${p.reference}`, sellerLink(seller.role, '/seller/earnings', '/my-earnings'));
  res.status(201).json({ success: true, data: { id: p._id } });
});

// Online equipment rent waiting to be paid out to owners, and cancelled bookings whose rent must be refunded.
export const rentalMoney = asyncHandler(async (req, res) => {
  // Online money held for owners: rent paid online, and online sales by farmers (sellers see theirs on the Sellers page).
  const [rentOwners, soldOnline] = await Promise.all([
    RentalBooking.aggregate([{ $match: { paymentMethod: 'online', paymentStatus: 'paid', status: { $in: EARNING_STATUSES } } }, { $group: { _id: '$owner' } }]),
    Order.aggregate([{ $match: { paymentMethod: 'online', paymentStatus: 'paid', status: { $in: ['placed', 'confirmed', 'shipped', 'delivered'] } } }, { $group: { _id: '$seller' } }]),
  ]);
  const farmerSellers = await User.find({ _id: { $in: soldOnline.map((g) => g._id) }, role: 'farmer' }).distinct('_id');
  const ownerIds = [...new Map([...rentOwners.map((g) => g._id), ...farmerSellers].map((id) => [String(id), id])).values()];
  const [owners, listings, refunds] = await Promise.all([
    User.find({ _id: { $in: ownerIds } }).select('name phone email role payout.upiId payout.accountName payout.accountLast4 payout.ifsc seller.upiId seller.bankAccountName seller.bankAccountLast4 seller.bankIfsc'),
    Rental.find({ owner: { $in: ownerIds }, upiId: { $exists: true, $ne: '' } }).select('owner upiId'),
    RentalBooking.find({ paymentStatus: 'refund_due' }).sort({ updatedAt: -1 }).limit(100).populate('rental', 'name').populate('renter', 'name phone'),
  ]);
  const rows = await Promise.all(owners.map(async (u) => ({
    id: u._id, name: u.name, phone: u.phone, email: u.email, role: u.role, owed: Math.max(0, await owedPaise(u._id)) / 100,
    upiIds: [...new Set([u.payout?.upiId, u.seller?.upiId, ...listings.filter((l) => String(l.owner) === String(u._id)).map((l) => l.upiId)].filter(Boolean))],
    bank: (u.payout?.accountLast4 || u.seller?.bankAccountLast4) ? { name: u.payout?.accountName || u.seller?.bankAccountName, last4: u.payout?.accountLast4 || u.seller?.bankAccountLast4, ifsc: u.payout?.ifsc || u.seller?.bankIfsc } : null,
  })));
  res.json({ success: true, data: {
    owners: rows.filter((r) => r.owed > 0),
    refunds: refunds.map((b) => ({ id: b._id, rentalName: b.rental?.name, renterName: b.renter?.name || 'Deleted user', renterPhone: b.renter?.phone, amount: b.amountPaise / 100, paymentId: b.razorpayPaymentId })),
  } });
});
// The only place a full account number leaves the server: an admin who is about to send money asks for it, and the request is logged.
export const revealPayout = asyncHandler(async (req, res) => {
  const u = await User.findOne({ _id: req.params.id, role: { $in: ['farmer', 'vendor'] } }).select('+payout.accountNumber +seller.bankAccountNumber');
  if (!u) throw new ApiError(404, 'Account not found');
  const d = u.role === 'farmer'
    ? { upiId: u.payout?.upiId, accountName: u.payout?.accountName, accountNumber: u.get('payout.accountNumber'), ifsc: u.payout?.ifsc }
    : { upiId: u.seller?.upiId, accountName: u.seller?.bankAccountName, accountNumber: u.get('seller.bankAccountNumber'), ifsc: u.seller?.bankIfsc };
  console.log(`Payout details of ${u._id} viewed by admin ${req.user.email}`);
  res.json({ success: true, data: { name: u.name, ...d } });
});

// The admin refunded the rent in the Razorpay dashboard; this clears it from the list and tells the renter.
export const rentalRefunded = asyncHandler(async (req, res) => {
  const b = await RentalBooking.findOneAndUpdate({ _id: req.params.id, paymentStatus: 'refund_due' }, { paymentStatus: 'refunded' }, { new: true }).populate('rental', 'name');
  if (!b) throw new ApiError(404, 'No refund is due for this booking');
  notify(b.renter, 'general', 'Rent refunded', `${b.rental?.name}: Rs ${(b.amountPaise / 100).toFixed(2)}`, '/my-bookings');
  res.json({ success: true, data: { id: b._id } });
});

export const listRentals = asyncHandler(async (req, res) => {
  const items = await Rental.find().sort({ createdAt: -1 }).limit(100).populate('owner', 'name');
  res.json({ success: true, data: items.map((r) => ({ id: r._id, name: r.name, type: r.type, owner: r.owner?.name, daily: r.dailyPaise ? r.dailyPaise / 100 : null, hourly: r.hourlyPaise ? r.hourlyPaise / 100 : null, active: r.active, blocked: r.blocked })) });
});
export const blockRental = asyncHandler(async (req, res) => {
  const r = await Rental.findByIdAndUpdate(req.params.id, { blocked: req.body.blocked }, { new: true });
  if (!r) throw new ApiError(404, 'Equipment not found');
  res.json({ success: true, data: { id: r._id, blocked: r.blocked } });
});

// ---- verification of farmers and vendors (documents) ----
export const listKyc = asyncHandler(async (req, res) => {
  const status = ['pending', 'verified', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const items = await User.find({ role: { $in: ['farmer', 'vendor'] }, 'kyc.status': status }).sort({ 'kyc.submittedAt': 1 }).limit(100);
  const docs = await KycDocument.find({ user: { $in: items.map((u) => u._id) } }).select('user type mime size updatedAt');
  res.json({ success: true, data: items.map((u) => ({
    id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role, village: u.village, district: u.district, state: u.state,
    shopName: u.seller?.shopName, address: u.seller?.address, licenceNumber: u.seller?.licenceNumber,
    status: u.kyc.status, note: u.kyc.note, submittedAt: u.kyc.submittedAt,
    documents: docs.filter((d) => String(d.user) === String(u._id)).map((d) => ({ id: d._id, type: d.type, mime: d.mime, size: d.size })),
  })) });
});

export const reviewKyc = asyncHandler(async (req, res) => {
  const { decision, note, submittedAt } = req.body;
  if (decision === 'reject' && !note) throw new ApiError(422, 'Give a reason so the person can upload the right documents');
  const u = await User.findOne({ _id: req.params.id, role: { $in: ['farmer', 'vendor'] } });
  if (!u) throw new ApiError(404, 'Account not found');
  if (!u.kyc?.submittedAt && effectiveKycStatus(u) !== 'verified') throw new ApiError(409, 'This person has not uploaded documents yet');
  // The admin approves the exact set of documents they looked at; a re-upload in between must be looked at again.
  if (submittedAt && u.kyc?.submittedAt && new Date(submittedAt).getTime() !== u.kyc.submittedAt.getTime()) throw new ApiError(409, 'New documents were uploaded just now. Reload and check them');
  const docs = await KycDocument.find({ user: u._id }).select('type');
  const types = docs.map((d) => d.type);
  if (decision === 'approve') {
    const gaps = missingDocs(u.role, types);
    if (gaps.length) throw new ApiError(409, `Required documents are missing: ${gaps.join(', ')}`);
  }
  u.kyc = { ...(u.kyc?.toObject?.() || {}), status: decision === 'approve' ? 'verified' : 'rejected', note: decision === 'approve' ? undefined : note, reviewedAt: new Date(), hidden: decision !== 'approve' };
  if (u.role === 'vendor') { u.seller.verification = decision === 'approve' ? 'verified' : 'rejected'; u.seller.verificationNote = decision === 'approve' ? undefined : note; }
  await u.save();

  let published = 0;
  if (decision === 'approve') {
    // Listings that were waiting for the old per-product review go live now (except ones an admin took down, and licensed categories with no licence document).
    const held = { seller: u._id, status: 'pending', takenDown: { $ne: true } };
    if (!types.includes('licence')) held.category = { $nin: LICENCE_REQUIRED };
    published = (await Product.updateMany(held, { status: 'approved', approvedAt: new Date() })).modifiedCount;
  }
  notify(u._id, 'seller_verification', decision === 'approve' ? 'You are verified' : 'Verification rejected',
    decision === 'approve' ? 'You can now add products. They go live as soon as you save them.' : note, u.role === 'vendor' ? '/seller/verification' : '/verification');
  res.json({ success: true, data: { id: u._id, status: u.kyc.status, published } });
});
