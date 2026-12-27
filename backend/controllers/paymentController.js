const crypto = require('node:crypto');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const SchoolClass = require('../models/SchoolClass');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolStudent = require('../models/SchoolStudent');
const mpesa = require('../services/mpesaService');
const hasCourseAccess = require('../utils/courseAccess');

const isValidId = (id) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
const ACCESS_PERIOD_MS = 24 * 60 * 60 * 1000;
const PAYMENT_EXPIRY_MS = 5 * 60 * 1000;
const SCHOOL_FEE_TERM = 'School fees';

const paymentResponse = (payment) => ({
  _id: payment._id,
  course: payment.course,
  courseTitle: payment.courseTitle,
  courses: payment.items?.length
    ? payment.items.map((item) => ({
      course: item.course,
      courseTitle: item.courseTitle,
      accessType: item.accessType,
      amountKes: item.amountKes,
    }))
    : [{
      course: payment.course,
      courseTitle: payment.courseTitle,
      accessType: payment.accessType,
      amountKes: payment.amountKes,
    }],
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

const getPaymentItems = (payment) => payment.items?.length
  ? payment.items
  : [{
    course: payment.course,
    courseTitle: payment.courseTitle,
    accessType: payment.accessType,
    subscriptionDays: payment.subscriptionDays,
    amountKes: payment.amountKes,
  }];

const schoolFeePaymentResponse = (payment) => ({
  _id: payment._id,
  amountKes: payment.amountKes,
  method: payment.method,
  reference: payment.mpesaReference,
  status: payment.status,
  receiptNumber: payment.receiptNumber || '',
  failureReason: payment.failureReason || '',
  expiresAt: payment.expiresAt || null,
  paybillShortcode: payment.method === 'paybill' ? mpesa.getShortcode('c2b') : '',
});

const getLinkedSchoolStudent = async (user) => {
  const admissionNumber = (user.profile?.admissionNumber || user.profile?.studentId || '').trim().toUpperCase();
  const filter = {
    isActive: true,
    $or: [
      { user: user._id },
      ...(admissionNumber ? [{ admissionNumber }] : []),
    ],
  };
  return SchoolStudent.findOne(filter).populate('class', 'name termFeeKes');
};

const startSchoolFeePayment = async (req, res, next) => {
  try {
    const { amountKes, method, phoneNumber } = req.body || {};
    if (!['stk_push', 'paybill'].includes(method)) {
      return res.status(400).json({ message: 'Select STK Push or Paybill' });
    }
    if (!Number.isSafeInteger(amountKes) || amountKes < 1 || amountKes > 10000000) {
      return res.status(400).json({ message: 'Enter a whole-number school fee amount in KES' });
    }
    let normalizedPhone = '';
    try {
      mpesa.assertCredentials(method === 'stk_push');
    } catch (error) {
      return res.status(503).json({ message: error.message });
    }
    if (method === 'stk_push') {
      normalizedPhone = mpesa.normalizePhoneNumber(phoneNumber);
      if (!normalizedPhone) {
        return res.status(400).json({ message: 'Enter a valid Kenyan M-PESA phone number' });
      }
    }

    const student = await getLinkedSchoolStudent(req.user);
    if (!student?.class) {
      return res.status(404).json({ message: 'Your student fee account is not linked to an active class. Contact your school administrator.' });
    }
    await SchoolFeePayment.updateMany(
      { student: student._id, status: 'pending', expiresAt: { $lte: new Date() } },
      {
        $set: {
          status: 'expired',
          failureReason: 'Payment not received within 5 minutes. Start a new payment to try again.',
        },
      }
    );
    const pending = await SchoolFeePayment.findOne({
      student: student._id,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
    if (pending) {
      return res.status(409).json({
        message: 'A school fee payment is already pending. Complete it or wait for it to expire before starting another.',
        payment: schoolFeePaymentResponse(pending),
      });
    }

    const totals = await SchoolFeePayment.aggregate([
      {
        $match: {
          student: student._id,
          $or: [{ status: 'paid' }, { status: { $exists: false } }],
        },
      },
      { $group: { _id: null, paidKes: { $sum: '$amountKes' } } },
    ]);
    const balanceKes = Math.max(0, (student.class.termFeeKes || 0) - (totals[0]?.paidKes || 0));
    if (balanceKes < 1) {
      return res.status(409).json({ message: 'There is no outstanding school fee balance for your account' });
    }
    if (amountKes > balanceKes) {
      return res.status(400).json({ message: `Payment cannot exceed your outstanding balance of KES ${balanceKes.toLocaleString()}` });
    }

    let payment;
    try {
      payment = await SchoolFeePayment.create({
        student: student._id,
        amountKes,
        term: SCHOOL_FEE_TERM,
        recordedBy: req.user._id,
        status: 'pending',
        method,
        mpesaReference: `LMSFEE${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        phoneNumber: normalizedPhone,
        paidAt: null,
        expiresAt: new Date(Date.now() + PAYMENT_EXPIRY_MS),
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: 'A school fee payment is already pending. Complete it or wait for it to expire before starting another.' });
      }
      throw error;
    }

    if (method === 'stk_push') {
      try {
        const stkResponse = await mpesa.startStkPush({
          phoneNumber: normalizedPhone,
          amountKes: payment.amountKes,
          reference: payment.mpesaReference,
          description: 'School fees',
        });
        payment.checkoutRequestId = stkResponse.CheckoutRequestID;
        payment.merchantRequestId = stkResponse.MerchantRequestID;
        payment.expiresAt = new Date(Date.now() + PAYMENT_EXPIRY_MS);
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

    return res.status(201).json({ payment: schoolFeePaymentResponse(payment) });
  } catch (error) {
    return next(error);
  }
};

const getSchoolFeePaymentStatus = async (req, res, next) => {
  try {
    if (!isValidId(req.params.paymentId)) {
      return res.status(400).json({ message: 'Invalid payment ID' });
    }
    const student = await getLinkedSchoolStudent(req.user);
    if (!student) return res.status(404).json({ message: 'School fee account not found' });
    const payment = await SchoolFeePayment.findOne({
      _id: req.params.paymentId,
      student: student._id,
    });
    if (!payment) return res.status(404).json({ message: 'Payment not found' });
    if (payment.status === 'pending' && payment.expiresAt <= new Date()) {
      payment.status = 'expired';
      payment.failureReason = 'Payment not received within 5 minutes. Start a new payment to try again.';
      await payment.save();
    }
    return res.status(200).json({ payment: schoolFeePaymentResponse(payment) });
  } catch (error) {
    return next(error);
  }
};

const createCourseAccess = async (payment) => {
  const items = getPaymentItems(payment);
  for (const item of items) {
    if (item.accessType === 'subscription') {
      const now = payment.paidAt || new Date();
      await Enrollment.updateOne(
        { student: payment.student, course: item.course },
        [{
          $set: {
            student: { $ifNull: ['$student', payment.student] },
            course: { $ifNull: ['$course', item.course] },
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
                    (item.subscriptionDays || payment.subscriptionDays) * ACCESS_PERIOD_MS,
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
        { student: payment.student, course: item.course },
        {
          $set: { accessType: 'one_time', accessExpiresAt: null },
          $setOnInsert: {
            student: payment.student,
            course: item.course,
            enrolledAt: payment.paidAt || new Date(),
            progress: 0,
            completedLessons: [],
          },
          $addToSet: { appliedPaymentIds: payment._id },
        },
        { upsert: true }
      );
    }
  }

  const enrollment = await Enrollment.findOne({
    student: payment.student,
    course: items[0].course,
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
    const { courseId, courseIds: requestedCourseIds, method } = req.body || {};
    if (requestedCourseIds === undefined && !isValidId(courseId)) {
      return res.status(400).json({ message: 'A valid course ID is required' });
    }
    const courseIds = requestedCourseIds === undefined ? [courseId] : requestedCourseIds;
    if (
      !Array.isArray(courseIds) ||
      courseIds.length < 1 ||
      courseIds.length > 20 ||
      courseIds.some((id) => !isValidId(id)) ||
      new Set(courseIds.map((id) => id.toLowerCase())).size !== courseIds.length
    ) {
      return res.status(400).json({ message: 'Select between 1 and 20 unique valid courses' });
    }
    if (!['stk_push', 'paybill'].includes(method)) {
      return res.status(400).json({ message: 'Select STK Push or Paybill' });
    }

    const courses = courseIds.length === 1
      ? [await Course.findById(courseIds[0])].filter(Boolean)
      : await Course.find({ _id: { $in: courseIds } });
    if (courses.length !== courseIds.length) {
      return res.status(404).json({ message: 'One or more selected courses were not found' });
    }
    const coursesById = new Map(courses.map((course) => [course._id.toString().toLowerCase(), course]));
    const selectedCourses = courseIds.map((id) => coursesById.get(id.toLowerCase()));
    const paymentItems = [];
    for (const course of selectedCourses) {
      if (course.status === 'archived') {
        return res.status(400).json({
          message: selectedCourses.length === 1
            ? 'This course is archived and no longer accepts payments'
            : `${course.title} is archived and no longer accepts payments`,
        });
      }
      if (!['one_time', 'subscription'].includes(course.accessType) || course.priceKes < 1) {
        return res.status(400).json({
          message: selectedCourses.length === 1
            ? 'This course is not configured for paid access'
            : `${course.title} is not configured for paid access`,
        });
      }
      const enrollment = await Enrollment.findOne({
        student: req.user._id,
        course: course._id,
      });
      if (
        hasCourseAccess(enrollment, course) &&
        !(course.accessType === 'subscription' && enrollment.accessType === 'subscription')
      ) {
        return res.status(409).json({
          message: selectedCourses.length === 1
            ? 'You already have access to this course'
            : `You already have access to ${course.title}`,
        });
      }
      paymentItems.push({
        course: course._id,
        courseTitle: course.title,
        accessType: course.accessType,
        subscriptionDays: course.accessType === 'subscription' ? course.subscriptionDays : null,
        amountKes: course.priceKes,
      });
    }
    const amountKes = paymentItems.reduce((total, item) => total + item.amountKes, 0);
    if (!Number.isSafeInteger(amountKes)) {
      return res.status(400).json({ message: 'The selected course total is too large' });
    }

    const now = new Date();
    await Payment.updateMany(
      {
        student: req.user._id,
        status: 'pending',
        $or: [
          { lockedCourseIds: { $in: courseIds } },
          { course: { $in: courseIds } },
          { 'items.course': { $in: courseIds } },
        ],
        expiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'expired',
          failureReason: 'Payment not received within 5 minutes. Start a new payment to try again.',
        },
      }
    );

    const existingPayment = await Payment.findOne({
      student: req.user._id,
      status: 'pending',
      $or: [
        { lockedCourseIds: { $in: courseIds } },
        { course: { $in: courseIds } },
        { 'items.course': { $in: courseIds } },
      ],
      expiresAt: { $gt: now },
    }).sort({ createdAt: -1 });
    if (existingPayment) {
      const existingCourseIds = getPaymentItems(existingPayment)
        .map((item) => item.course.toString().toLowerCase())
        .sort();
      const requestedIds = courseIds.map((id) => id.toLowerCase()).sort();
      const sameCourses = existingCourseIds.length === requestedIds.length &&
        existingCourseIds.every((id, index) => id === requestedIds[index]);
      if (!sameCourses || existingPayment.method !== method) {
        return res.status(409).json({
          message: 'A payment is already pending for one or more selected courses. Complete or wait for it to expire before starting another.',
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
        course: paymentItems[0].course,
        courseTitle: paymentItems[0].courseTitle,
        accessType: paymentItems[0].accessType,
        subscriptionDays: paymentItems[0].subscriptionDays,
        items: paymentItems,
        lockedCourseIds: courseIds,
        method,
        reference: `LMS${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        amountKes,
        phoneNumber,
        expiresAt: new Date(Date.now() + PAYMENT_EXPIRY_MS),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const concurrentPayment = await Payment.findOne({
        student: req.user._id,
        status: 'pending',
        $or: [
          { lockedCourseIds: { $in: courseIds } },
          { course: { $in: courseIds } },
          { 'items.course': { $in: courseIds } },
        ],
      });
      if (!concurrentPayment) throw error;
      const concurrentIds = getPaymentItems(concurrentPayment)
        .map((item) => item.course.toString().toLowerCase())
        .sort();
      const requestedIds = courseIds.map((id) => id.toLowerCase()).sort();
      const sameCourses = concurrentIds.length === requestedIds.length &&
        concurrentIds.every((id, index) => id === requestedIds[index]);
      if (!sameCourses || concurrentPayment.method !== method) {
        return res.status(409).json({
          message: 'A payment is already pending for one or more selected courses.',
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
          description: `LMS ${paymentItems.length} course${paymentItems.length === 1 ? '' : 's'}`,
        });
        payment.checkoutRequestId = stkResponse.CheckoutRequestID;
        payment.merchantRequestId = stkResponse.MerchantRequestID;
        payment.expiresAt = new Date(Date.now() + PAYMENT_EXPIRY_MS);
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
    const course = await Course.findById(req.params.courseId).select('_id status accessType');
    if (!course) return res.status(404).json({ message: 'Course not found' });

    const now = new Date();
    const coursePaymentFilter = {
      student: req.user._id,
      $or: [
        { lockedCourseIds: course._id },
        { course: course._id },
        { 'items.course': course._id },
      ],
    };
    await Payment.updateMany(
      {
        ...coursePaymentFilter,
        status: 'pending',
        expiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'expired',
          failureReason: 'Payment not received within 5 minutes. Start a new payment to try again.',
        },
      }
    );

    const [enrollment, recentPayment] = await Promise.all([
      Enrollment.findOne({ student: req.user._id, course: course._id }),
      Payment.findOne({
        ...coursePaymentFilter,
        status: { $in: ['pending', 'expired', 'failed', 'cancelled'] },
      }).sort({ createdAt: -1 }),
    ]);

    res.status(200).json({
      hasAccess: hasCourseAccess(enrollment, course),
      accessExpiresAt: enrollment?.accessExpiresAt || null,
      pendingPayment: recentPayment ? paymentResponse(recentPayment) : null,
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
      payment.failureReason = 'Payment not received within 5 minutes. Start a new payment to try again.';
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
      const schoolFeePayment = await SchoolFeePayment.findOne({ checkoutRequestId: result.CheckoutRequestID });
      if (!schoolFeePayment) {
        console.warn('Received M-PESA STK callback for an unknown checkout request');
        return res.sendStatus(200);
      }
      if (schoolFeePayment.status === 'paid') return res.sendStatus(200);
      if (String(result.ResultCode) !== '0') {
        await SchoolFeePayment.updateOne(
          { _id: schoolFeePayment._id, status: 'pending' },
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
      if (amountKes !== schoolFeePayment.amountKes || !receiptNumber) {
        console.warn('M-PESA school fee callback did not match the expected amount or receipt');
        return res.sendStatus(200);
      }
      await SchoolFeePayment.updateOne(
        { _id: schoolFeePayment._id, status: 'pending' },
        { $set: { status: 'paid', receiptNumber, paidAt: new Date(), failureReason: '' } }
      );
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
    const schoolFeePayment = payment ? null : await SchoolFeePayment.findOne({
      mpesaReference: reference,
      method: 'paybill',
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    const expectedAmount = payment?.amountKes ?? schoolFeePayment?.amountKes;
    if (!expectedAmount || !Number.isInteger(amountKes) || amountKes !== expectedAmount) {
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
    const schoolFeePayment = payment ? null : await SchoolFeePayment.findOne({
      mpesaReference: reference,
      method: 'paybill',
    });
    const expectedAmount = payment?.amountKes ?? schoolFeePayment?.amountKes;
    if (!expectedAmount || expectedAmount !== amountKes) {
      console.warn('Received M-PESA C2B confirmation without a matching payment');
      return acceptC2B(res, 1, 'No matching payment');
    }
    if (schoolFeePayment) {
      if (schoolFeePayment.status === 'paid' && schoolFeePayment.receiptNumber === receiptNumber) {
        return acceptC2B(res);
      }
      if (!['pending', 'expired'].includes(schoolFeePayment.status)) {
        return acceptC2B(res, 1, 'Payment is not pending');
      }
      await SchoolFeePayment.updateOne(
        { _id: schoolFeePayment._id, status: { $in: ['pending', 'expired'] } },
        { $set: { status: 'paid', receiptNumber, paidAt: new Date(), failureReason: '' } }
      );
      return acceptC2B(res);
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
  getSchoolFeePaymentStatus,
  getPaymentStatus,
  startSchoolFeePayment,
  startPayment,
  stkCallback,
};
