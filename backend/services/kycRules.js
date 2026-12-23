// Pure rules for seller verification (no database), so they can be unit-tested.
// Farmers and vendors upload documents once after signing up. An admin verifies the ACCOUNT once; after that every product
// the person lists goes live at once (no per-product approval).

export const DOC_TYPES = ['identity', 'farmProof', 'shopProof', 'licence'];
// What must be on file before an admin can verify, per role. `licence` is optional here but required to list seeds, fertilizers and bio-pesticides.
export const REQUIRED_DOCS = { farmer: ['identity', 'farmProof'], vendor: ['identity', 'shopProof'] };
export const ALLOWED_DOCS = { farmer: ['identity', 'farmProof', 'licence'], vendor: ['identity', 'shopProof', 'licence'] };
export const MAX_DOC_BYTES = 3 * 1024 * 1024;

// Vendors that an admin verified before this feature existed stay verified (they have no documents on file).
export function effectiveKycStatus(user) {
  const status = user?.kyc?.status || 'not_submitted';
  if (status !== 'not_submitted') return status;
  if (user?.role === 'vendor' && user?.seller?.verification === 'verified') return 'verified';
  return 'not_submitted';
}
export const needsKyc = (user) => user?.role === 'farmer' || user?.role === 'vendor';
export const isVerified = (user) => effectiveKycStatus(user) === 'verified';

// Look at the first bytes: the filename and Content-Type the browser sends are never trusted.
export function sniffDocument(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buf.length > 8 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  return null;
}

export const missingDocs = (role, haveTypes) => (REQUIRED_DOCS[role] || []).filter((t) => !haveTypes.includes(t));
