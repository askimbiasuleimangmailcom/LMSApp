const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const User = require('../models/User');
const { seedActiveSuperAdmin, seedCourses } = require('../scripts/seed');

test('sample seeding assigns new and legacy courses without overwriting existing content', async (t) => {
  const originalFindOne = Course.findOne;
  const originalCreate = Course.create;
  const superAdmin = { _id: 'super-admin-id' };
  const legacyCourse = {
    title: 'The Complete UX Design Process',
    description: 'Existing learner-edited description',
    lessons: [{ title: 'Existing learner-edited lesson' }],
    instructor: { email: 'maya.chen@lms.example' },
    saved: false,
    async save() { this.saved = true; },
  };
  const userOwnedCourse = {
    title: 'Modern JavaScript: From Fundamentals to APIs',
    description: 'Keep this description',
    instructor: { email: 'instructor@example.com' },
    saved: false,
    async save() { this.saved = true; },
  };
  const existingCourses = new Map([
    [legacyCourse.title, legacyCourse],
    [userOwnedCourse.title, userOwnedCourse],
  ]);
  const created = [];

  Course.findOne = ({ title }) => ({
    populate: async () => existingCourses.get(title) || null,
  });
  Course.create = async (values) => { created.push(values); };
  t.after(() => {
    Course.findOne = originalFindOne;
    Course.create = originalCreate;
  });

  const result = await seedCourses(superAdmin);

  assert.deepEqual(result, { inserted: 2, reassigned: 1, unchanged: 1 });
  assert.equal(legacyCourse.instructor, superAdmin._id);
  assert.equal(legacyCourse.saved, true);
  assert.equal(legacyCourse.description, 'Existing learner-edited description');
  assert.deepEqual(legacyCourse.lessons, [{ title: 'Existing learner-edited lesson' }]);
  assert.equal(userOwnedCourse.instructor.email, 'instructor@example.com');
  assert.equal(userOwnedCourse.saved, false);
  assert.equal(created.length, 2);
  assert.ok(created.every((course) => course.instructor === superAdmin._id));
});

test('automatic seeding selects an active Super Admin account', async (t) => {
  const originalFindOneUser = User.findOne;
  const originalFindOneCourse = Course.findOne;
  const originalCreateCourse = Course.create;
  const superAdmin = { _id: 'active-super-admin' };
  const inserted = [];
  let userFilter;

  User.findOne = (filter) => {
    userFilter = filter;
    return { sort: async () => superAdmin };
  };
  Course.findOne = () => ({ populate: async () => null });
  Course.create = async (course) => { inserted.push(course); };
  t.after(() => {
    User.findOne = originalFindOneUser;
    Course.findOne = originalFindOneCourse;
    Course.create = originalCreateCourse;
  });

  const result = await seedActiveSuperAdmin();

  assert.deepEqual(userFilter, { role: 'superadmin', isActive: { $ne: false } });
  assert.equal(result.inserted, 4);
  assert.ok(inserted.every((course) => course.instructor === superAdmin._id));
});
