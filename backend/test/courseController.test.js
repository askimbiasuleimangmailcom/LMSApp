const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const { createCourse, updateCourse } = require('../controllers/courseController');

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

test('course creators can choose paid access when creating a course', async (t) => {
  const originalCreate = Course.create;
  let created;
  const course = {
    populate: async () => course,
  };
  Course.create = async (data) => {
    created = data;
    return course;
  };
  t.after(() => { Course.create = originalCreate; });

  const res = response();
  await createCourse({
    user: { _id: '0123456789abcdef01234567' },
    body: {
      title: 'Paid course',
      description: 'A course description long enough for validation.',
      accessType: 'subscription',
      priceKes: 1500,
      subscriptionDays: 60,
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(created.accessType, 'subscription');
  assert.equal(created.priceKes, 1500);
  assert.equal(created.subscriptionDays, 60);
});

test('course descriptions keep formatting and remove unsafe HTML', async (t) => {
  const originalCreate = Course.create;
  let created;
  const course = { populate: async () => course };
  Course.create = async (data) => {
    created = data;
    return course;
  };
  t.after(() => { Course.create = originalCreate; });

  const res = response();
  await createCourse({
    user: { _id: '0123456789abcdef01234567' },
    body: {
      title: 'Formatted course',
      description: '<p>A sufficiently long <strong>formatted</strong> description.</p><script>bad()</script>',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.match(created.description, /<strong>formatted<\/strong>/);
  assert.doesNotMatch(created.description, /<script|bad\(\)/i);
});

test('course owners can edit access, price, term, and publication status', async (t) => {
  const originalFindById = Course.findById;
  const course = {
    _id: '1123456789abcdef01234567',
    instructor: { toString: () => '0123456789abcdef01234567' },
    title: 'Course',
    description: 'A course description long enough for validation.',
    thumbnail: '',
    thumbnailOrientation: 'auto',
    status: 'published',
    accessType: 'free',
    priceKes: 0,
    subscriptionDays: 30,
    save: async () => {},
    populate: async () => course,
  };
  Course.findById = async () => course;
  t.after(() => { Course.findById = originalFindById; });

  const res = response();
  await updateCourse({
    params: { id: course._id },
    user: { role: 'instructor', _id: '0123456789abcdef01234567' },
    body: {
      accessType: 'subscription',
      priceKes: 900,
      subscriptionDays: 45,
      status: 'archived',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(course.accessType, 'subscription');
  assert.equal(course.priceKes, 900);
  assert.equal(course.subscriptionDays, 45);
  assert.equal(course.status, 'archived');
});

test('course creators cannot save a paid course without a valid price', async (t) => {
  const originalCreate = Course.create;
  let createCalled = false;
  Course.create = async () => {
    createCalled = true;
    return {};
  };
  t.after(() => { Course.create = originalCreate; });

  const res = response();
  await createCourse({
    user: { _id: '0123456789abcdef01234567' },
    body: {
      title: 'Paid course',
      description: 'A course description long enough for validation.',
      accessType: 'one_time',
      priceKes: 0,
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.equal(createCalled, false);
});
