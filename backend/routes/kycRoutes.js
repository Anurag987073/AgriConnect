import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idRule } from '../validators/farmValidators.js';
import { ApiError } from '../utils/ApiError.js';
import { DOC_TYPES, MAX_DOC_BYTES } from '../services/kycRules.js';
import { myKyc, submitDocuments, downloadDocument } from '../controllers/kycController.js';

const router = Router();
const uploader = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DOC_BYTES, files: DOC_TYPES.length, fields: 0 } })
  .fields(DOC_TYPES.map((name) => ({ name, maxCount: 1 })));
const perUser = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user._id),
  message: { success: false, message: 'Upload limit reached. Try again later' } });

router.use(protect);
router.get('/', authorize('farmer', 'vendor'), myKyc);
router.post('/documents', authorize('farmer', 'vendor'), perUser,
  (req, res, next) => uploader(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'Each file must be 3 MB or smaller'));
    return next(new ApiError(400, 'Upload the documents in the expected fields'));
  }), submitDocuments);
router.get('/documents/:id', idRule, validate, downloadDocument);   // owner or admin, checked inside
export default router;
