const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const AdminAuditLog = require('../models/AdminAuditLog');
const SchoolClass = require('../models/SchoolClass');
const User = require('../models/User');
const { createUser, updateCourse, updateUserRole } = require('../controllers/adminController');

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

test('creating a shared administrator account requires Super Admin and enables required 2FA setup', async (t) => {
  const originalCreate = User.create;
  const originalAuditCreate = AdminAuditLog.create;
  let created;
  User.create = async (input) => {
    created = input;
    return { ...input, _id: '3123456789abcdef01234567', isActive: true, twoFactorMethods: [] };
  };
  AdminAuditLog.create = async () => ({});
  t.after(() => {
    User.create = originalCreate;
    AdminAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await createUser({
    user: { role: 'superadmin', _id: '2123456789abcdef01234567', name: 'Root', email: 'root@example.test' },
    body: { name: 'New Administrator', email: 'new-admin@example.test', password: 'secure-password', role: 'admin' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(created.twoFactorSetupRequired, true);

  const deniedResponse = response();
  await createUser({
    user: { role: 'admin', _id: '4123456789abcdef01234567', name: 'Admin', email: 'admin@example.test' },
    body: { name: 'Another Teacher', email: 'another@example.test', password: 'secure-password', role: 'instructor' },
  }, deniedResponse, (error) => { throw error; });
  assert.equal(deniedResponse.statusCode, 403);
});

test('teacher accounts cannot be changed to non-instructor roles while assigned to school classes', async (t) => {
  const originals = {
    findById: User.findById,
    courseExists: Course.exists,
    classExists: SchoolClass.exists,
  };
  const target = { _id: '3123456789abcdef01234567', role: 'instructor', isActive: true };
  User.findById = async () => target;
  Course.exists = async () => false;
  SchoolClass.exists = async () => true;
  t.after(() => {
    User.findById = originals.findById;
    Course.exists = originals.courseExists;
    SchoolClass.exists = originals.classExists;
  });

  const res = response();
  await updateUserRole({
    params: { userId: target._id },
    body: { role: 'student' },
    user: { role: 'superadmin', _id: '2123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /reassign.*school classes/i);
});
