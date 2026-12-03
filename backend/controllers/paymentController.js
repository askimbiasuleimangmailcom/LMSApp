const crypto = require('node:crypto');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const mpesa = require('../services/mpesaService');
const hasCourseAccess = require('../utils/courseAccess');

const isValidId = (id) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
const ACCESS_PERIOD_MS = 24 * 60 * 60 * 1000;
const PAYMENT_EXPIRY_MS = 30 * 60 * 1000;

const paymentResponse = (payment) => ({
  _id: payment._id,
  course: payment.course,
  courseTitle: payment.courseTitle,
  accessType: payment.accessType,
  method: payment.method,
  reference: payment.reference,
  amountKes: payment.amountKes,
  status: payment.status === 'paid' && !payment.accessGrantedAt ? 'processing' : payment.status,
  receiptNumber: payment.receiptNumber || '',
  failureReason: payment.failureReason || '',
  accessExpiresAt: payment.accessExpiresAt || null,
  paybillShortcode: payment.method === 'paybill' ? mpesa.getShortcode('c2b') : '',
  createdAt: payment.createdAt,
});

const createCourseAccess = async (payment) => {
  if (payment.accessType === 'subscription') {
    const now = payment.paidAt || new Date();
    await Enrollment.updateOne(
      { student: payment.student, course: payment.course },
      [{
        $set: {
          student: { $ifNull: ['$student', payment.student] },
          course: { $ifNull: ['$course', payment.course] },
          accessType: 'subscription',
          accessExpiresAt: {
            $cond: [
              { $in: [payment._id, { $ifNull: ['$appliedPaymentIds', []] }] },
              '$accessExpiresAt',
              {
                $add: [
                  {
                    $max: [
                      {
                        $cond: [
                          { $eq: ['$accessType', 'subscription'] },
                          { $ifNull: ['$accessExpiresAt', now] },
                          now,
                        ],
                      },
                      now,
                    ],
                  },
                  payment.subscriptionDays * ACCESS_PERIOD_MS,
                ],
              },
            ],
          },
          appliedPaymentIds: {
            $setUnion: [
              { $ifNull: ['$appliedPaymentIds', []] },
              [payment._id],
            ],
          },
          enrolledAt: { $ifNull: ['$enrolledAt', now] },
          progress: { $ifNull: ['$progress', 0] },
          completedLessons: { $ifNull: ['$completedLessons', []] },
          createdAt: { $ifNull: ['$createdAt', now] },
          updatedAt: now,
        },
      }],
      { upsert: true }
    );
  } else {
    await Enrollment.updateOne(
      { student: payment.student, course: payment.course },
      {
        $set: { accessType: 'one_time', accessExpiresAt: null },
        $setOnInsert: {
          student: payment.student,
          course: payment.course,
          enrolledAt: payment.paidAt || new Date(),
          progress: 0,
          completedLessons: [],
        },
        $addToSet: { appliedPaymentIds: payment._id },
      },
      { upsert: true }
    );
  }

  const enrollment = await Enrollment.findOne({
    student: payment.student,
    course: payment.course,
  }).select('accessExpiresAt');
  payment.accessExpiresAt = enrollment?.accessExpiresAt || null;
  payment.accessGrantedAt = new Date();
  await payment.save();
};

const confirmPayment = async (payment, receiptNumber, paidAt = new Date()) => {
  const claimedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['pending', 'expired', 'failed', 'cancelled'] } },
    {
      $set: {
        status: 'paid',
        receiptNumber,
        paidAt,
        failureReason: '',
      },
    },
    { new: true }
  );
  const paidPayment = claimedPayment || await Payment.findById(payment._id);
  if (!paidPayment || paidPayment.status !== 'paid' || paidPayment.receiptNumber !== receiptNumber) {
    return false;
  }
  await createCourseAccess(paidPayment);
  return true;
};

const startPayment = async (req, res, next) => {
  try {
    const { courseId, method } = req.body || {};
    if (!isValidId(courseId)) {
      return res.status(400).json({ message: 'A valid course ID is required' });
    }
    if (!['stk_push', 'paybill'].includes(method)) {
      return res.status(400).json({ message: 'Select STK Push or Paybill' });
    }

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (course.status === 'archived') {
      return res.status(400).json({ message: 'This course is archived and no longer accepts payments' });
    }
    if (!['one_time', 'subscription'].includes(course.accessType) || course.priceKes < 1) {
      return res.status(400).json({ message: 'This course is not configured for paid access' });
    }

    const existingEnrollment = await Enrollment.findOne({
      student: req.user._id,
      course: course._id,
    });
    if (
      hasCourseAccess(existingEnrollment, course) &&
      !(course.accessType === 'subscription' && existingEnrollment.accessType === 'subscription')
    ) {
      return res.status(409).json({ message: 'You already have access to this course' });
    }

    const now = new Date();
    await Payment.updateMany(
      {
        student: req.user._id,
        course: course._id,
        status: 'pending',
        expiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'expired',
          failureReason: 'Payment request expired. Start a new payment to try again.',
        },
      }
    );

    const existingPayment = await Payment.findOne({
      student: req.user._id,
      course: course._id,
      status: 'pending',
        expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
    if (existingPayment) {
      if (existingPayment.method !== method) {
        return res.status(409).json({
          message: 'A payment is already pending for this course. Complete it using the same payment method.',
          payment: paymentResponse(existingPayment),
        });
      }
      return res.status(200).json({ payment: paymentResponse(existingPayment) });
    }

    try {
      mpesa.assertCredentials(method === 'stk_push');
    } catch (error) {
      return res.status(503).json({ message: error.message });
    }

    const phoneNumber = method === 'stk_push'
      ? mpesa.normalizePhoneNumber(req.body.phoneNumber)
      : '';
    if (method === 'stk_push' && !phoneNumber) {
      return res.status(400).json({ message: 'Enter a valid Kenyan M-PESA phone number' });
    }

    let payment;
    try {
      payment = await Payment.create({
        student: req.user._id,
        course: course._id,
        courseTitle: course.title,
        accessType: course.accessType,
        subscriptionDays: course.accessType === 'subscription' ? course.subscriptionDays : null,
        method,
        reference: `LMS${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        amountKes: course.priceKes,
        phoneNumber,
        expiresAt: new Date(Date.now() + PAYMENT_EXPIRY_MS),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const concurrentPayment = await Payment.findOne({
        student: req.user._id,
        course: course._id,
        status: 'pending',
      });
      if (!concurrentPayment) throw error;
      if (concurrentPayment.method !== method) {
        return res.status(409).json({
          message: 'A payment is already pending for this course. Complete it using the same payment method.',
          payment: paymentResponse(concurrentPayment),
        });
      }
      return res.status(200).json({ payment: paymentResponse(concurrentPayment) });
    }

    if (method === 'stk_push') {
      try {
        const stkResponse = await mpesa.startStkPush({
          phoneNumber,
          amountKes: payment.amountKes,
          reference: payment.reference,
          description: `LMS ${course.title}`,
        });
        payment.checkoutRequestId = stkResponse.CheckoutRequestID;
        payment.merchantRequestId = stkResponse.MerchantRequestID;
        await payment.save();
      } catch (error) {
        payment.status = 'failed';
        payment.failureReason = error.message.slice(0, 250);
        await payment.save();
        return res.status(502).json({
          message: 'Could not start the M-PESA prompt. Check the sandbox configuration and try again.',
        });
      }
    }

    res.status(201).json({ payment: paymentResponse(payment) });
  } catch (error) {
    next(error);
  }
};

const getCoursePaymentStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }
    const course = await Course.findById(req.params.courseId).select('_id accessType');
    if (!course) return res.status(404).json({ message: 'Course not found' });

    const [enrollment, pendingPayment] = await Promise.all([
      Enrollment.findOne({ student: req.user._id, course: course._id }),
      Payment.findOne({
        student: req.user._id,
        course: course._id,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 }),
    ]);

    res.status(200).json({
      hasAccess: hasCourseAccess(enrollment, course),
      accessExpiresAt: enrollment?.accessExpiresAt || null,
      pendingPayment: pendingPayment ? paymentResponse(pendingPayment) : null,
    });
  } catch (error) {
    next(error);
  }
};

const getPaymentStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.paymentId)) {
      return res.status(400).json({ message: 'Invalid payment ID' });
    }
    const payment = await Payment.findOne({
      _id: req.params.paymentId,
      student: req.user._id,
    });
    if (!payment) return res.status(404).json({ message: 'Payment not found' });

    if (payment.status === 'pending' && payment.expiresAt <= new Date()) {
      payment.status = 'expired';
      payment.failureReason = 'Payment request expired. Start a new payment to try again.';
      await payment.save();
    }
    if (payment.status === 'paid' && !payment.accessGrantedAt) {
      await createCourseAccess(payment);
    }
    res.status(200).json({ payment: paymentResponse(payment) });
  } catch (error) {
    next(error);
  }
};

const rejectCallback = (res) => res.status(403).json({ message: 'Invalid M-PESA callback token' });
const getC2BData = (req) => req.body?.TransID ? req.body : null;
const acceptC2B = (res, resultCode = 0, resultDesc = 'Accepted') =>
  res.status(200).json({ ResultCode: resultCode, ResultDesc: resultDesc });

const stkCallback = async (req, res, next) => {
  if (!mpesa.isValidCallbackToken(req.query.token)) return rejectCallback(res);

  try {
    const result = req.body?.Body?.stkCallback;
    if (!result?.CheckoutRequestID) return res.sendStatus(200);
    const payment = await Payment.findOne({ checkoutRequestId: result.CheckoutRequestID });
    if (!payment) {
      console.warn('Received M-PESA STK callback for an unknown checkout request');
      return res.sendStatus(200);
    }
    if (payment.status === 'paid') {
      if (payment.receiptNumber) await createCourseAccess(payment);
      return res.sendStatus(200);
    }
    if (String(result.ResultCode) !== '0') {
      await Payment.updateOne(
        { _id: payment._id, status: 'pending' },
        {
          $set: {
            status: String(result.ResultCode) === '1032' ? 'cancelled' : 'failed',
            failureReason: String(result.ResultDesc || 'M-PESA payment was not completed').slice(0, 250),
          },
        }
      );
      return res.sendStatus(200);
    }

    const items = result.CallbackMetadata?.Item || [];
    const metadata = Object.fromEntries(items.map((item) => [item.Name, item.Value]));
    const amountKes = Number(metadata.Amount);
    const receiptNumber = String(metadata.MpesaReceiptNumber || '');
    if (amountKes !== payment.amountKes || !receiptNumber) {
      console.warn('M-PESA STK callback did not match the expected amount or receipt');
      return res.sendStatus(200);
    }
    await confirmPayment(payment, receiptNumber);
    return res.sendStatus(200);
  } catch (error) {
    next(error);
  }
};

const c2bValidation = async (req, res, next) => {
  if (!mpesa.isValidCallbackToken(req.query.token)) return rejectCallback(res);
  try {
    const data = getC2BData(req);
    const shortcode = String(data?.BusinessShortCode || '');
    const reference = String(data?.BillRefNumber || '').trim().toUpperCase();
    const amountKes = Number(data?.TransAmount);
    if (!data || shortcode !== mpesa.getShortcode('c2b')) {
      return acceptC2B(res, 1, 'Invalid payment details');
    }
    const payment = await Payment.findOne({
      reference,
      method: 'paybill',
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    if (!payment || !Number.isInteger(amountKes) || amountKes !== payment.amountKes) {
      return acceptC2B(res, 1, 'Invalid account reference or amount');
    }
    return acceptC2B(res);
  } catch (error) {
    next(error);
  }
};

const c2bConfirmation = async (req, res, next) => {
  if (!mpesa.isValidCallbackToken(req.query.token)) return rejectCallback(res);
  try {
    const data = getC2BData(req);
    const shortcode = String(data?.BusinessShortCode || '');
    const reference = String(data?.BillRefNumber || '').trim().toUpperCase();
    const receiptNumber = String(data?.TransID || '').trim();
    const amountKes = Number(data?.TransAmount);
    if (!data || shortcode !== mpesa.getShortcode('c2b') ||
        !receiptNumber || !Number.isInteger(amountKes)) {
      return acceptC2B(res, 1, 'Invalid payment details');
    }

    const payment = await Payment.findOne({ reference, method: 'paybill' });
    if (!payment || payment.amountKes !== amountKes) {
      console.warn('Received M-PESA C2B confirmation without a matching payment');
      return acceptC2B(res, 1, 'No matching payment');
    }
    if (payment.status === 'paid' && payment.receiptNumber === receiptNumber) {
      await createCourseAccess(payment);
      return acceptC2B(res);
    }
    if (!['pending', 'expired'].includes(payment.status)) {
      return acceptC2B(res, 1, 'Payment is not pending');
    }

    await confirmPayment(payment, receiptNumber);
    return acceptC2B(res);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  c2bConfirmation,
  c2bValidation,
  getCoursePaymentStatus,
  getPaymentStatus,
  startPayment,
  stkCallback,
};
