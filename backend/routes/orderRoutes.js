import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idRule } from '../validators/farmValidators.js';
import { orderRules, paymentVerifyRules, statusRules, trackingRules, refundRequestRules, refundDecisionRules, refundSentRules } from '../validators/marketValidators.js';
import { options, placeOrder, payInfo, verifyPayment, myOrders, sellingOrders, cancelMine, updateStatus, updateTracking, requestRefund, sellerDecideRefund, sellerMarkRefunded } from '../controllers/orderController.js';

const router = Router();
router.use(protect);
router.post('/', authorize('farmer', 'vendor', 'customer'), orderRules, validate, placeOrder);
router.get('/options', options);
router.get('/mine', myOrders);
router.get('/selling', authorize('farmer', 'vendor'), sellingOrders);
router.get('/:id/pay', idRule, validate, payInfo);
router.post('/:id/verify-payment', idRule, paymentVerifyRules, validate, verifyPayment);
router.post('/:id/cancel', idRule, validate, cancelMine);
router.patch('/:id/status', authorize('farmer', 'vendor'), idRule, statusRules, validate, updateStatus);
router.patch('/:id/tracking', authorize('farmer', 'vendor'), idRule, trackingRules, validate, updateTracking);
router.post('/:id/refund', idRule, refundRequestRules, validate, requestRefund);                                    // buyer
router.patch('/:id/refund', authorize('farmer', 'vendor'), idRule, refundDecisionRules, validate, sellerDecideRefund);  // seller
router.post('/:id/refund/sent', authorize('farmer', 'vendor'), idRule, refundSentRules, validate, sellerMarkRefunded);  // seller, cash orders
export default router;
