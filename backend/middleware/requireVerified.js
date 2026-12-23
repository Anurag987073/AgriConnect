import { ApiError } from '../utils/ApiError.js';
import { effectiveKycStatus, isVerified } from '../services/kycRules.js';

// Farmers and vendors may list products only after an admin has verified their documents.
export const requireVerified = (req, res, next) => {
  if (isVerified(req.user)) return next();
  const status = effectiveKycStatus(req.user);
  const msg = {
    pending: 'Your documents are being checked. You can add products as soon as an admin verifies them',
    rejected: `Your verification was rejected${req.user.kyc?.note ? `: ${req.user.kyc.note}` : ''}. Upload corrected documents to continue`,
  }[status] || 'Upload your documents for verification before adding products';
  return next(new ApiError(403, msg, { code: 'KYC_REQUIRED', kycStatus: status }));
};
