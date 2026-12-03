const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const AdminAuditLog = require('../models/AdminAuditLog');
const { updateCourse } = require('../controllers/adminController');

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
});

test('super admins persist course access type, price, and subscription term', async (t) => {
  const originalFindById = Course.findById;
  const originalAuditCreate = AdminAuditLog.create;
  const courseId = '0123456789abcdef01234567';
  const course = {
    _id: courseId,
    title: 'Sample course',
    description: 'A sample course description.',
    thumbnail: '',
    status: 'published',
    accessType: 'free',
    priceKes: 0,
    subscriptionDays: 30,
    instructor: { toString: () => '1123456789abcdef01234567' },
    save: async () => {},
    populate: async () => course,
  };
  Course.findById = async () => course;
  AdminAuditLog.create = async () => ({});
  t.after(() => {
    Course.findById = originalFindById;
    AdminAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await updateCourse({
    params: { courseId },
    user: {
      role: 'superadmin',
      _id: '2123456789abcdef01234567',
      name: 'Super Admin',
      email: 'admin@example.test',
    },
    body: { accessType: 'subscription', priceKes: 1200, subscriptionDays: 45 },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.course.accessType, 'subscription');
  assert.equal(res.body.course.priceKes, 1200);
  assert.equal(res.body.course.subscriptionDays, 45);
});
