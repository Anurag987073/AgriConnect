import { KycDocument } from '../models/KycDocument.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ALLOWED_DOCS, REQUIRED_DOCS, effectiveKycStatus, missingDocs, sniffDocument } from '../services/kycRules.js';

const docView = (d) => ({ id: d._id, type: d.type, mime: d.mime, size: d.size, uploadedAt: d.updatedAt });

export const statusView = async (user) => {
  const docs = await KycDocument.find({ user: user._id }).select('type mime size updatedAt');
  return {
    status: effectiveKycStatus(user), note: user.kyc?.note, submittedAt: user.kyc?.submittedAt,
    required: REQUIRED_DOCS[user.role] || [], allowed: ALLOWED_DOCS[user.role] || [],
    documents: docs.map(docView), hasLicence: docs.some((d) => d.type === 'licence'),
  };
};

export const myKyc = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await statusView(req.user) });
});

// multipart: one file per document type, field name = the type (identity, farmProof / shopProof, licence).
export const submitDocuments = asyncHandler(async (req, res) => {
  const allowed = ALLOWED_DOCS[req.user.role] || [];
  const files = req.files || {};
  const stray = Object.keys(files).filter((k) => !allowed.includes(k));
  if (stray.length) throw new ApiError(422, `Document type not accepted for your account: ${stray.join(', ')}`);

  const incoming = [];
  for (const type of allowed) {
    const f = files[type]?.[0];
    if (!f) continue;
    const kind = sniffDocument(f.buffer);
    if (!kind) throw new ApiError(415, 'Only JPG, PNG, WebP or PDF files are allowed');
    incoming.push({ type, mime: kind.mime, size: f.buffer.length, data: f.buffer });
  }
  const have = (await KycDocument.find({ user: req.user._id }).select('type')).map((d) => d.type);
  const gaps = missingDocs(req.user.role, [...new Set([...have, ...incoming.map((d) => d.type)])]);
  if (gaps.length) throw new ApiError(422, `Please upload: ${gaps.join(', ')}`, { missing: gaps });
  if (!incoming.length) throw new ApiError(422, 'Choose at least one file to upload');

  await Promise.all(incoming.map((d) => KycDocument.findOneAndUpdate({ user: req.user._id, type: d.type }, { ...d }, { upsert: true, new: true, setDefaultsOnInsert: true })));

  // Any new upload puts the account back in the admin's queue, so a verified account cannot swap its documents unseen.
  const user = await User.findById(req.user._id);
  user.kyc = { ...(user.kyc?.toObject?.() || {}), status: 'pending', note: undefined, submittedAt: new Date(), reviewedAt: undefined };
  if (user.role === 'vendor') user.seller.verification = 'pending';
  await user.save();
  res.status(201).json({ success: true, data: await statusView(user), user: user.toSafeObject() });
});

// The file itself: only its owner or an admin. Never cached, never sniffed by the browser.
export const downloadDocument = asyncHandler(async (req, res) => {
  const d = await KycDocument.findById(req.params.id).select('+data');
  if (!d || (String(d.user) !== String(req.user._id) && req.user.role !== 'admin')) throw new ApiError(404, 'Document not found');
  if (req.user.role === 'admin') console.log(`KYC document ${d._id} of ${d.user} viewed by admin ${req.user.email}`);
  res.set({ 'Content-Type': d.mime, 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'", 'Cross-Origin-Resource-Policy': 'cross-origin' });
  res.send(d.data);
});
