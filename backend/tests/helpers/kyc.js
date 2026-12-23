// Marks an account as verified straight in the database, for tests that are about something else than verification.
export async function verifyByEmail(email, withLicence = true) {
  const { User } = await import('../../models/User.js');
  const { KycDocument } = await import('../../models/KycDocument.js');
  const u = await User.findOne({ email });
  u.kyc = { status: 'verified', reviewedAt: new Date(), submittedAt: new Date(), hidden: false };
  if (u.role === 'vendor') u.seller.verification = 'verified';
  await u.save();
  if (withLicence) await KycDocument.findOneAndUpdate({ user: u._id, type: 'licence' }, { mime: 'application/pdf', size: 5, data: Buffer.from('%PDF-') }, { upsert: true });
  return u;
}
