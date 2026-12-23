import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveKycStatus, isVerified, missingDocs, sniffDocument } from '../../services/kycRules.js';

test('status: new accounts are not verified, old verified vendors stay verified', () => {
  assert.equal(effectiveKycStatus({ role: 'farmer' }), 'not_submitted');
  assert.equal(effectiveKycStatus({ role: 'farmer', kyc: { status: 'pending' } }), 'pending');
  assert.equal(effectiveKycStatus({ role: 'vendor', seller: { verification: 'verified' } }), 'verified');
  assert.equal(effectiveKycStatus({ role: 'vendor', seller: { verification: 'verified' }, kyc: { status: 'rejected' } }), 'rejected');
  assert.equal(effectiveKycStatus({ role: 'farmer', seller: { verification: 'verified' } }), 'not_submitted');   // only vendors are grandfathered
  assert.equal(isVerified({ role: 'farmer', kyc: { status: 'verified' } }), true);
  assert.equal(isVerified({ role: 'customer' }), false);
});

test('required documents differ for farmers and vendors', () => {
  assert.deepEqual(missingDocs('farmer', ['identity']), ['farmProof']);
  assert.deepEqual(missingDocs('vendor', ['identity']), ['shopProof']);
  assert.deepEqual(missingDocs('vendor', ['identity', 'shopProof']), []);
});

test('document type is decided by the file bytes', () => {
  assert.equal(sniffDocument(Buffer.from('%PDF-1.7 hello world'))?.mime, 'application/pdf');
  assert.equal(sniffDocument(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]))?.mime, 'image/jpeg');
  assert.equal(sniffDocument(Buffer.from('<html><script>alert(1)</script></html>')), null);
  assert.equal(sniffDocument(Buffer.from('MZ\u0090\u0000 this is an exe renamed to .jpg')), null);
});
