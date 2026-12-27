const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const CourseAsset = require('../models/CourseAsset');
const {
  createCourse,
  getAllCourses,
  getCourseById,
  getCourseMedia,
  updateCourse,
} = require('../controllers/courseController');

const response = () => ({
  statusCode: 200,
  body: null,
  headers: {},
  status(code) {
    this.statusCode = code;
    return this;
  },
  set(headers) {
    this.headers = headers;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
  send(payload) {
    this.body = payload;
    return this;
  },
});

test('course media is served with image type and cross-origin cache headers', async (t) => {
  const originalFindOne = CourseAsset.findOne;
  const image = Buffer.from('image bytes');
  let filter;
  CourseAsset.findOne = (query) => {
    filter = query;
    return {
      select: async () => ({ contentType: 'image/png', data: image }),
    };
  };
  t.after(() => { CourseAsset.findOne = originalFindOne; });

  const res = response();
  await getCourseMedia({
    params: { mediaId: '0123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.equal(res.headers['Content-Type'], 'image/png');
  assert.equal(res.headers['Cross-Origin-Resource-Policy'], 'cross-origin');
  assert.deepEqual(res.body, image);
  assert.deepEqual(filter.contentType.$in, ['image/jpeg', 'image/png', 'image/webp']);
});

test('public course media endpoint never serves private PDF assets', async (t) => {
  const originalFindOne = CourseAsset.findOne;
  CourseAsset.findOne = () => ({ select: async () => null });
  t.after(() => { CourseAsset.findOne = originalFindOne; });

  const res = response();
  await getCourseMedia({
    params: { mediaId: '0123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, 'Course media not found');
});

test('only platform admins can include archived courses in the course manager list', async (t) => {
  const originals = {
    find: Course.find,
    countDocuments: Course.countDocuments,
  };
  const filters = [];
  Course.find = (filter) => {
    filters.push(filter);
    return {
      select() { return this; },
      populate() { return this; },
      sort() { return this; },
      skip() { return this; },
      limit: async () => [],
    };
  };
  Course.countDocuments = async () => 0;
  t.after(() => {
    Course.find = originals.find;
    Course.countDocuments = originals.countDocuments;
  });

  await getAllCourses({
    user: { role: 'admin', _id: '1123456789abcdef01234567' },
    query: { includeArchived: 'true' },
  }, response(), (error) => { throw error; });
  await getAllCourses({
    user: { role: 'student', _id: '2123456789abcdef01234567' },
    query: { includeArchived: 'true' },
  }, response(), (error) => { throw error; });

  assert.equal(filters[0].status, undefined);
  assert.deepEqual(filters[1].status, { $ne: 'archived' });
});

test('course owners can load their course after instructor population', async (t) => {
  const originalFindById = Course.findById;
  const instructorId = '1123456789abcdef01234567';
  const course = {
    _id: '2123456789abcdef01234567',
    instructor: { _id: instructorId, name: 'Course owner' },
    description: 'A course description long enough for validation.',
    lessons: [],
    toObject() {
      return {
        _id: this._id,
        instructor: this.instructor,
        description: this.description,
        lessons: this.lessons,
      };
    },
  };
  Course.findById = () => ({ populate: async () => course });
  t.after(() => { Course.findById = originalFindById; });

  const res = response();
  await getCourseById({
    params: { id: course._id },
    user: { role: 'instructor', _id: instructorId },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.course._id, course._id);
});

test('instructors still cannot load another instructor’s course', async (t) => {
  const originalFindById = Course.findById;
  const course = {
    _id: '2123456789abcdef01234567',
    instructor: { _id: '3123456789abcdef01234567', name: 'Course owner' },
    description: 'A course description long enough for validation.',
    lessons: [],
    toObject() {
      return {
        _id: this._id,
        instructor: this.instructor,
        description: this.description,
        lessons: this.lessons,
      };
    },
  };
  Course.findById = () => ({ populate: async () => course });
  t.after(() => { Course.findById = originalFindById; });

  const res = response();
  await getCourseById({
    params: { id: course._id },
    user: { role: 'instructor', _id: '1123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, 'You can only view your own courses');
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
