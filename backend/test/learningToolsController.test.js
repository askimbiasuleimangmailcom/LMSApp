const test = require('node:test');
const assert = require('node:assert/strict');
const Assignment = require('../models/Assignment');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const {
  createAssignment,
  listAssignments,
} = require('../controllers/learningToolsController');
const { changePassword } = require('../controllers/authController');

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

test('instructors cannot create assignments for another instructor’s course', async (t) => {
  const previousFindById = Course.findById;
  const previousCreate = Assignment.create;
  let created = false;
  Course.findById = () => ({
    select: async () => ({
      _id: '0123456789abcdef01234567',
      instructor: { toString: () => 'different-instructor' },
    }),
  });
  Assignment.create = async () => { created = true; };
  t.after(() => {
    Course.findById = previousFindById;
    Assignment.create = previousCreate;
  });

  const res = response();
  await createAssignment({
    user: { _id: 'instructor-id', role: 'instructor' },
    body: {
      courseId: '0123456789abcdef01234567',
      title: 'Assignment',
      instructions: 'Complete the task.',
      dueAt: '2026-12-10T12:00:00.000Z',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(created, false);
});

test('students without active enrollment cannot view course assignments', async (t) => {
  const previousFindById = Course.findById;
  const previousEnrollmentFindOne = Enrollment.findOne;
  const previousAssignmentFind = Assignment.find;
  let queriedAssignments = false;
  Course.findById = () => ({
    select: async () => ({
      _id: '0123456789abcdef01234567',
      instructor: { toString: () => 'instructor-id' },
      accessType: 'free',
    }),
  });
  Enrollment.findOne = async () => null;
  Assignment.find = () => { queriedAssignments = true; };
  t.after(() => {
    Course.findById = previousFindById;
    Enrollment.findOne = previousEnrollmentFindOne;
    Assignment.find = previousAssignmentFind;
  });

  const res = response();
  await listAssignments({
    user: { _id: 'student-id', role: 'student' },
    query: { courseId: '0123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(queriedAssignments, false);
});

test('password changes require the current password and matching confirmation', async (t) => {
  const previousFindById = User.findById;
  let saved = false;
  const user = {
    comparePassword: async (candidate) => candidate === 'current-password',
    save: async () => { saved = true; },
  };
  User.findById = () => ({ select: async () => user });
  t.after(() => { User.findById = previousFindById; });

  const mismatch = response();
  await changePassword({
    user: { _id: 'user-id' },
    body: {
      currentPassword: 'current-password',
      newPassword: 'new-password',
      confirmPassword: 'different-password',
    },
  }, mismatch, (error) => { throw error; });
  assert.equal(mismatch.statusCode, 400);
  assert.equal(saved, false);

  const wrongCurrent = response();
  await changePassword({
    user: { _id: 'user-id' },
    body: {
      currentPassword: 'wrong-password',
      newPassword: 'new-password',
      confirmPassword: 'new-password',
    },
  }, wrongCurrent, (error) => { throw error; });
  assert.equal(wrongCurrent.statusCode, 401);
  assert.equal(saved, false);

  const success = response();
  await changePassword({
    user: { _id: 'user-id' },
    body: {
      currentPassword: 'current-password',
      newPassword: 'new-password',
      confirmPassword: 'new-password',
    },
  }, success, (error) => { throw error; });
  assert.equal(success.statusCode, 200);
  assert.equal(user.password, 'new-password');
  assert.equal(saved, true);
});
