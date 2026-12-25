const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const mpesa = require('../services/mpesaService');
const {
  getPaymentStatus,
  getCoursePaymentStatus,
  startPayment,
  stkCallback,
} = require('../controllers/paymentController');
const {
  enrollInCourse,
  getCourseProgress,
  getMyCourses,
  markLessonComplete,
} = require('../controllers/enrollmentController');
const { getCourseById } = require('../controllers/courseController');

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
  sendStatus(code) {
    this.statusCode = code;
    return this;
  },
});

test('students cannot create an M-PESA payment for a free course', async (t) => {
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  const originalCreate = Payment.create;
  let created = false;
  Course.findById = async () => ({
    _id: '0123456789abcdef01234567',
    title: 'Free course',
    status: 'published',
    accessType: 'free',
    priceKes: 0,
  });
  Enrollment.findOne = async () => null;
  Payment.create = async () => {
    created = true;
    throw new Error('Payment should not be created');
  };
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
    Payment.create = originalCreate;
  });

  const res = response();
  await startPayment({
    user: { _id: 'student-id' },
    body: { courseId: '0123456789abcdef01234567', method: 'stk_push' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'This course is not configured for paid access');
  assert.equal(created, false);
});

test('rejects unknown payment methods before creating a payment', async (t) => {
  const originalFindById = Course.findById;
  let courseRead = false;
  Course.findById = async () => {
    courseRead = true;
    return null;
  };
  t.after(() => { Course.findById = originalFindById; });

  const res = response();
  await startPayment({
    user: { _id: 'student-id' },
    body: { courseId: '0123456789abcdef01234567', method: 'card' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Select STK Push or Paybill');
  assert.equal(courseRead, false);
});

test('paid courses cannot be enrolled through the free enrollment endpoint', async (t) => {
  const originalFindById = Course.findById;
  const courseId = '0123456789abcdef01234567';
  Course.findById = async () => ({
    _id: courseId,
    status: 'published',
    accessType: 'one_time',
    instructor: { toString: () => 'instructor-id' },
  });
  t.after(() => { Course.findById = originalFindById; });

  const res = response();
  await enrollInCourse({
    body: { courseId },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 402);
  assert.equal(res.body.message, 'Payment is required before enrolling in this course');
});

test('students can enroll directly in free courses', async (t) => {
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  const originalCreate = Enrollment.create;
  const courseId = '0123456789abcdef01234567';
  let created = false;
  Course.findById = async () => ({
    _id: courseId,
    status: 'published',
    accessType: 'free',
    instructor: { toString: () => 'instructor-id' },
  });
  Enrollment.findOne = async () => null;
  Enrollment.create = async () => {
    created = true;
    return { populate: async () => {} };
  };
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
    Enrollment.create = originalCreate;
  });

  const res = response();
  await enrollInCourse({
    body: { courseId },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(created, true);
});

test('a prior free enrollment does not bypass payment after a course becomes paid', async (t) => {
  const originalFindById = Course.findById;
  const originalEnrollmentFindOne = Enrollment.findOne;
  const originalPaymentFindOne = Payment.findOne;
  const originalPaymentUpdateMany = Payment.updateMany;
  const originalPaymentCreate = Payment.create;
  const originalAssertCredentials = mpesa.assertCredentials;
  const courseId = '0123456789abcdef01234567';
  let created = false;
  Course.findById = async () => ({
    _id: courseId,
    title: 'Paid course',
    status: 'published',
    accessType: 'one_time',
    priceKes: 500,
  });
  Enrollment.findOne = async () => ({
    accessType: 'free',
    appliedPaymentIds: [],
  });
  Payment.updateMany = async () => {};
  Payment.findOne = () => ({ sort: async () => null });
  Payment.create = async (values) => {
    created = true;
    return {
      ...values,
      _id: 'payment-id',
      status: 'pending',
      createdAt: new Date(),
    };
  };
  mpesa.assertCredentials = () => {};
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalEnrollmentFindOne;
    Payment.findOne = originalPaymentFindOne;
    Payment.updateMany = originalPaymentUpdateMany;
    Payment.create = originalPaymentCreate;
    mpesa.assertCredentials = originalAssertCredentials;
  });

  const res = response();
  await startPayment({
    body: { courseId, method: 'paybill' },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(created, true);
});

test('multi-course checkout snapshots only selected paid courses and totals their prices', async (t) => {
  const originalCourseFind = Course.find;
  const originalEnrollmentFindOne = Enrollment.findOne;
  const originalPaymentFindOne = Payment.findOne;
  const originalPaymentUpdateMany = Payment.updateMany;
  const originalPaymentCreate = Payment.create;
  const originalAssertCredentials = mpesa.assertCredentials;
  const courseIds = [
    '0123456789abcdef01234567',
    '1123456789abcdef01234567',
  ];
  let createdPayment;
  let paymentCreatedAt;
  Course.find = async () => [
    {
      _id: courseIds[0],
      title: 'Course One',
      status: 'published',
      accessType: 'one_time',
      priceKes: 500,
    },
    {
      _id: courseIds[1],
      title: 'Course Two',
      status: 'published',
      accessType: 'subscription',
      subscriptionDays: 30,
      priceKes: 400,
    },
  ];
  Enrollment.findOne = async () => null;
  Payment.updateMany = async () => {};
  Payment.findOne = () => ({ sort: async () => null });
  Payment.create = async (values) => {
    createdPayment = values;
    paymentCreatedAt = Date.now();
    return {
      ...values,
      _id: 'payment-id',
      status: 'pending',
      createdAt: new Date(),
    };
  };
  mpesa.assertCredentials = () => {};
  t.after(() => {
    Course.find = originalCourseFind;
    Enrollment.findOne = originalEnrollmentFindOne;
    Payment.findOne = originalPaymentFindOne;
    Payment.updateMany = originalPaymentUpdateMany;
    Payment.create = originalPaymentCreate;
    mpesa.assertCredentials = originalAssertCredentials;
  });

  const res = response();
  await startPayment({
    body: { courseIds, method: 'paybill' },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(createdPayment.amountKes, 900);
  const paymentWindowMs = createdPayment.expiresAt.getTime() - paymentCreatedAt;
  assert.ok(paymentWindowMs > 299000 && paymentWindowMs <= 300000);
  assert.deepEqual(createdPayment.lockedCourseIds, courseIds);
  assert.deepEqual(
    createdPayment.items.map((item) => item.courseTitle),
    ['Course One', 'Course Two'],
  );
  assert.equal(res.body.payment.courses.length, 2);
});

test('a successful M-PESA callback unlocks every and only course in that payment', async (t) => {
  const originalPaymentFindOne = Payment.findOne;
  const originalPaymentFindOneAndUpdate = Payment.findOneAndUpdate;
  const originalEnrollmentUpdateOne = Enrollment.updateOne;
  const originalEnrollmentFindOne = Enrollment.findOne;
  const originalIsValidCallbackToken = mpesa.isValidCallbackToken;
  const courseIds = [
    '0123456789abcdef01234567',
    '1123456789abcdef01234567',
  ];
  const payment = {
    _id: 'payment-id',
    student: 'student-id',
    status: 'pending',
    amountKes: 900,
    accessType: 'one_time',
    course: courseIds[0],
    courseTitle: 'Course One',
    subscriptionDays: null,
    items: [
      {
        course: courseIds[0],
        courseTitle: 'Course One',
        accessType: 'one_time',
        amountKes: 500,
      },
      {
        course: courseIds[1],
        courseTitle: 'Course Two',
        accessType: 'subscription',
        subscriptionDays: 30,
        amountKes: 400,
      },
    ],
    paidAt: new Date(),
    save: async () => {},
  };
  const grantedCourseIds = [];
  Payment.findOne = async () => payment;
  Payment.findOneAndUpdate = async () => {
    payment.status = 'paid';
    payment.receiptNumber = 'ABC123';
    return payment;
  };
  Enrollment.updateOne = async (filter) => {
    grantedCourseIds.push(filter.course);
  };
  Enrollment.findOne = () => ({ select: async () => ({ accessExpiresAt: null }) });
  mpesa.isValidCallbackToken = () => true;
  t.after(() => {
    Payment.findOne = originalPaymentFindOne;
    Payment.findOneAndUpdate = originalPaymentFindOneAndUpdate;
    Enrollment.updateOne = originalEnrollmentUpdateOne;
    Enrollment.findOne = originalEnrollmentFindOne;
    mpesa.isValidCallbackToken = originalIsValidCallbackToken;
  });

  const res = response();
  await stkCallback({
    query: { token: 'valid-token' },
    body: {
      Body: {
        stkCallback: {
          CheckoutRequestID: 'checkout-id',
          ResultCode: 0,
          CallbackMetadata: {
            Item: [
              { Name: 'Amount', Value: 900 },
              { Name: 'MpesaReceiptNumber', Value: 'ABC123' },
            ],
          },
        },
      },
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(grantedCourseIds, courseIds);
});

test('course content is hidden until a learner has course access', async (t) => {
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  const course = {
    accessType: 'one_time',
    instructor: { _id: 'instructor-id' },
    lessons: [{
      videoUrl: 'https://example.test/lesson.mp4',
      content: 'Paid lesson content',
      objectives: ['Learn something'],
      keyTakeaways: ['Remember this'],
    }],
  };
  Course.findById = () => ({ populate: async () => course });
  Enrollment.findOne = async () => null;
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
  });

  const res = response();
  await getCourseById({
    params: { id: '0123456789abcdef01234567' },
    user: { _id: 'student-id', role: 'student' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.hasAccess, false);
  assert.equal(res.body.course.lessonCount, 1);
  assert.deepEqual(res.body.course.lessons, []);
});

test('free course lessons stay locked until the student enrolls', async (t) => {
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  const course = {
    accessType: 'free',
    instructor: { _id: 'instructor-id' },
    lessons: [{ title: 'Free lesson', content: 'Lesson content' }],
  };
  Course.findById = () => ({ populate: async () => course });
  Enrollment.findOne = async () => null;
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
  });

  const res = response();
  await getCourseById({
    params: { id: '0123456789abcdef01234567' },
    user: { _id: 'student-id', role: 'student' },
  }, res, (error) => { throw error; });

  assert.equal(res.body.hasAccess, false);
  assert.deepEqual(res.body.course.lessons, []);
});

test('paid learner access persists across sessions but is disabled while a course is archived', async (t) => {
  const originalFindById = Course.findById;
  const originalEnrollmentFindOne = Enrollment.findOne;
  const courseId = '0123456789abcdef01234567';
  const lesson = {
    _id: '1123456789abcdef01234567',
    videoUrl: 'https://example.test/lesson.mp4',
    content: 'Paid lesson content',
    objectives: ['Learn something'],
    keyTakeaways: ['Remember this'],
  };
  const courseData = {
    _id: courseId,
    status: 'archived',
    accessType: 'one_time',
    instructor: { _id: 'instructor-id' },
    lessons: [lesson],
  };
  Course.findById = () => ({
    populate: async () => ({
      ...courseData,
      lessons: [{ ...lesson }],
    }),
  });
  Enrollment.findOne = async () => ({
    accessType: 'one_time',
    appliedPaymentIds: ['confirmed-payment-id'],
  });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalEnrollmentFindOne;
  });

  const archivedResponse = response();
  await getCourseById({
    params: { id: courseId },
    user: { _id: 'student-id', role: 'student' },
  }, archivedResponse, (error) => { throw error; });
  assert.equal(archivedResponse.body.hasAccess, false);
  assert.deepEqual(archivedResponse.body.course.lessons, []);

  courseData.status = 'published';
  const republishedResponse = response();
  await getCourseById({
    params: { id: courseId },
    user: { _id: 'student-id', role: 'student' },
  }, republishedResponse, (error) => { throw error; });
  assert.equal(republishedResponse.body.hasAccess, true);
  assert.equal(republishedResponse.body.course.lessons[0].content, 'Paid lesson content');
});

test('course progress is blocked when an administrator archives a paid course', async (t) => {
  const originalFindById = Course.findById;
  const originalEnrollmentFindOne = Enrollment.findOne;
  Course.findById = () => ({
    select: async () => ({
      title: 'Archived course',
      status: 'archived',
      accessType: 'one_time',
      lessons: [],
    }),
  });
  Enrollment.findOne = async () => ({
    accessType: 'one_time',
    appliedPaymentIds: ['confirmed-payment-id'],
  });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalEnrollmentFindOne;
  });

  const res = response();
  await getCourseProgress({
    params: { courseId: '0123456789abcdef01234567' },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
});

test('a prior free enrollment does not expose a course after it becomes paid', async (t) => {
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  const course = {
    accessType: 'one_time',
    instructor: { _id: 'instructor-id' },
    lessons: [{
      videoUrl: 'https://example.test/lesson.mp4',
      content: 'Paid lesson content',
      objectives: ['Learn something'],
      keyTakeaways: ['Remember this'],
    }],
  };
  Course.findById = () => ({ populate: async () => course });
  Enrollment.findOne = async () => ({
    accessType: 'free',
    appliedPaymentIds: [],
  });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
  });

  const res = response();
  await getCourseById({
    params: { id: '0123456789abcdef01234567' },
    user: { _id: 'student-id', role: 'student' },
  }, res, (error) => { throw error; });

  assert.equal(res.body.hasAccess, false);
  assert.deepEqual(res.body.course.lessons, []);
});

test('payment status requires payment for a legacy free enrollment on a paid course', async (t) => {
  const originalFindById = Course.findById;
  const originalEnrollmentFindOne = Enrollment.findOne;
  const originalPaymentFindOne = Payment.findOne;
  const originalPaymentUpdateMany = Payment.updateMany;
  const courseId = '0123456789abcdef01234567';
  Course.findById = () => ({
    select: async () => ({ _id: courseId, accessType: 'subscription' }),
  });
  Enrollment.findOne = async () => ({
    accessType: 'free',
    appliedPaymentIds: [],
  });
  Payment.updateMany = async () => {};
  Payment.findOne = () => ({ sort: async () => null });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalEnrollmentFindOne;
    Payment.findOne = originalPaymentFindOne;
    Payment.updateMany = originalPaymentUpdateMany;
  });

  const res = response();
  await getCoursePaymentStatus({
    params: { courseId },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.body.hasAccess, false);
});

test('course payment status expires an overdue request and returns not-paid feedback after reload', async (t) => {
  const originalFindById = Course.findById;
  const originalEnrollmentFindOne = Enrollment.findOne;
  const originalPaymentFindOne = Payment.findOne;
  const originalPaymentUpdateMany = Payment.updateMany;
  const courseId = '0123456789abcdef01234567';
  let expiredFilter;
  const expiredPayment = {
    _id: '1123456789abcdef01234567',
    course: courseId,
    courseTitle: 'Course',
    accessType: 'one_time',
    method: 'stk_push',
    reference: 'LMSABC123',
    amountKes: 500,
    status: 'pending',
    expiresAt: new Date(Date.now() - 1000),
    failureReason: '',
  };
  Course.findById = () => ({
    select: async () => ({ _id: courseId, status: 'published', accessType: 'one_time' }),
  });
  Enrollment.findOne = async () => null;
  Payment.updateMany = async (filter, update) => {
    expiredFilter = filter;
    expiredPayment.status = update.$set.status;
    expiredPayment.failureReason = update.$set.failureReason;
  };
  Payment.findOne = () => ({ sort: async () => expiredPayment });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalEnrollmentFindOne;
    Payment.findOne = originalPaymentFindOne;
    Payment.updateMany = originalPaymentUpdateMany;
  });

  const res = response();
  await getCoursePaymentStatus({
    params: { courseId },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(expiredFilter.status, 'pending');
  assert.ok(expiredFilter.expiresAt.$lte instanceof Date);
  assert.equal(expiredPayment.status, 'expired');
  assert.equal(res.body.hasAccess, false);
  assert.equal(res.body.pendingPayment.status, 'expired');
  assert.match(res.body.pendingPayment.failureReason, /within 5 minutes/);
});

test('expired subscriptions cannot update lesson progress', async (t) => {
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  const courseId = '0123456789abcdef01234567';
  const lessonId = '1123456789abcdef01234567';
  let saved = false;
  Course.findById = () => ({
    select: async () => ({
      lessons: { id: () => ({ _id: lessonId }) },
    }),
  });
  Enrollment.findOne = async () => ({
    accessType: 'subscription',
    accessExpiresAt: new Date(Date.now() - 1000),
    completedLessons: [],
    save: async () => { saved = true; },
  });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
  });

  const res = response();
  await markLessonComplete({
    params: { courseId, lessonId },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(saved, false);
});

test('expired subscriptions do not expose lessons in the learner course list', async (t) => {
  const originalFind = Enrollment.find;
  const enrollment = {
    accessType: 'subscription',
    accessExpiresAt: new Date(Date.now() - 1000),
    course: { lessons: [{ content: 'Private course content' }] },
    toObject() {
      return { ...this };
    },
  };
  Enrollment.find = () => ({
    populate() {
      return {
        sort: async () => [enrollment],
      };
    },
  });
  t.after(() => { Enrollment.find = originalFind; });

  const res = response();
  await getMyCourses({ user: { _id: 'student-id' } }, res, (error) => { throw error; });

  assert.deepEqual(enrollment.course.lessons, []);
  assert.equal(res.body.enrollments[0].hasAccess, false);
});

test('payment status lookup is restricted to the owning student', async (t) => {
  const originalFindOne = Payment.findOne;
  let filter;
  Payment.findOne = async (query) => {
    filter = query;
    return null;
  };
  t.after(() => { Payment.findOne = originalFindOne; });

  const res = response();
  await getPaymentStatus({
    params: { paymentId: '0123456789abcdef01234567' },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, {
    _id: '0123456789abcdef01234567',
    student: 'student-id',
  });
  assert.equal(res.statusCode, 404);
});

test('pending payment is automatically marked not paid after its five-minute window', async (t) => {
  const originalFindOne = Payment.findOne;
  let saved = false;
  const payment = {
    status: 'pending',
    expiresAt: new Date(Date.now() - 1000),
    save: async () => { saved = true; },
  };
  Payment.findOne = async () => payment;
  t.after(() => { Payment.findOne = originalFindOne; });

  const res = response();
  await getPaymentStatus({
    params: { paymentId: '0123456789abcdef01234567' },
    user: { _id: 'student-id' },
  }, res, (error) => { throw error; });

  assert.equal(payment.status, 'expired');
  assert.match(payment.failureReason, /within 5 minutes/);
  assert.equal(saved, true);
  assert.equal(res.body.payment.status, 'expired');
});

test('M-PESA callbacks reject requests without the shared callback token', async (t) => {
  const originalToken = process.env.MPESA_CALLBACK_TOKEN;
  process.env.MPESA_CALLBACK_TOKEN = 'a-long-random-callback-token-value';
  t.after(() => {
    if (originalToken === undefined) delete process.env.MPESA_CALLBACK_TOKEN;
    else process.env.MPESA_CALLBACK_TOKEN = originalToken;
  });

  const res = response();
  await stkCallback({ query: { token: 'wrong-token' } }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, 'Invalid M-PESA callback token');
});
