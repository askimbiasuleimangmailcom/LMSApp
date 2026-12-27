const express = require('express');
const { rateLimit } = require('express-rate-limit');
const {
  c2bConfirmation,
  c2bValidation,
  getCoursePaymentStatus,
  getSchoolFeePaymentStatus,
  getPaymentStatus,
  startSchoolFeePayment,
  startPayment,
  stkCallback,
} = require('../controllers/paymentController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');

const router = express.Router();
const paymentLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
});
const callbackLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

router.post('/callback/stk', callbackLimit, stkCallback);
router.post('/callback/c2b-validation', callbackLimit, c2bValidation);
router.post('/callback/c2b-confirmation', callbackLimit, c2bConfirmation);

router.post('/', protect, authorize('student'), requirePermission('payments.create'), paymentLimit, startPayment);
router.post('/school-fees', protect, authorize('student'), requirePermission('school.fees.pay'), paymentLimit, startSchoolFeePayment);
router.get('/school-fees/:paymentId', protect, authorize('student'), requirePermission('school.fees.pay'), getSchoolFeePaymentStatus);
router.get('/course/:courseId', protect, authorize('student'), requirePermission('payments.status.read'), getCoursePaymentStatus);
router.get('/:paymentId', protect, authorize('student'), requirePermission('payments.status.read'), getPaymentStatus);

module.exports = router;
