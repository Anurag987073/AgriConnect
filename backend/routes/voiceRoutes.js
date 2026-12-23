import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { protect, authorize } from '../middleware/auth.js';
import { command, startSession, status } from '../controllers/voiceController.js';

// Any signed-in account (farmer, seller/vendor, customer, admin), because the assistant is on every page.
// Login is still required (each call costs voice minutes). Role is read from the database on every call.
const router = Router();
router.use(protect, authorize('farmer', 'vendor', 'customer', 'admin'));

// Every call uses Omni Dimension balance, so starting sessions is limited per account, not per IP.
const perHour = Math.max(1, Number(process.env.VOICE_SESSIONS_PER_HOUR) || 6);
const sessionLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: perHour, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id), message: { success: false, message: 'You have used the voice assistant many times this hour. Please try again later' } });
const commandLimit = rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id), message: { success: false, message: 'Too many requests. Please slow down' } });

router.get('/status', status);
router.post('/session', sessionLimit, startSession);
router.post('/command', commandLimit, command);
export default router;
