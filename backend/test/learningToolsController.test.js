const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Course = require('../models/Course');
const CourseAsset = require('../models/CourseAsset');
const CourseResource = require('../models/CourseResource');
const DiscussionPost = require('../models/DiscussionPost');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const {
  createAssignment,
  createDiscussionPost,
  createResource,
  deleteDiscussionPost,
  downloadResource,
  listAssignments,
  listResources,
  submitAssignment,
  updateDiscussionPost,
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

test('admins can create assignments for courses they oversee', async (t) => {
  const previousFindById = Course.findById;
  const previousCreate = Assignment.create;
  let createdAssignment;
  const course = {
    _id: '0123456789abcdef01234567',
    instructor: { toString: () => 'course-owner' },
  };
  Course.findById = () => ({ select: async () => course });
  Assignment.create = async (input) => {
    createdAssignment = input;
    return { ...input, _id: '1123456789abcdef01234567' };
  };
  t.after(() => {
    Course.findById = previousFindById;
    Assignment.create = previousCreate;
  });

  const res = response();
  await createAssignment({
    user: { _id: 'admin-id', role: 'admin' },
    body: {
      courseId: course._id,
      title: 'Assignment',
      instructions: 'Complete the task.',
      dueAt: '2026-12-10T12:00:00.000Z',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(createdAssignment.instructor.toString(), 'course-owner');
});

test('assignment instructions store safe rich text', async (t) => {
  const previousFindById = Course.findById;
  const previousCreate = Assignment.create;
  let createdAssignment;
  const course = {
    _id: '0123456789abcdef01234567',
    instructor: { toString: () => 'instructor-id' },
  };
  Course.findById = () => ({ select: async () => course });
  Assignment.create = async (input) => {
    createdAssignment = input;
    return input;
  };
  t.after(() => {
    Course.findById = previousFindById;
    Assignment.create = previousCreate;
  });

  const res = response();
  await createAssignment({
    user: { _id: 'instructor-id', role: 'instructor' },
    body: {
      courseId: course._id,
      title: 'Formatted assignment',
      instructions: '<p>Submit <u>formatted work</u>.</p><script>bad()</script>',
      dueAt: '2027-01-10T12:00:00.000Z',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.match(createdAssignment.instructions, /<u>formatted work<\/u>/);
  assert.doesNotMatch(createdAssignment.instructions, /<script|bad\(\)/i);
});

test('resource descriptions store safe rich text', async (t) => {
  const previousFindById = Course.findById;
  const previousCreate = CourseResource.create;
  let createdResource;
  const course = {
    _id: '0123456789abcdef01234567',
    instructor: { toString: () => 'instructor-id' },
  };
  Course.findById = () => ({ select: async () => course });
  CourseResource.create = async (input) => {
    createdResource = input;
    return {
      _id: '1123456789abcdef01234567',
      toObject: () => ({ ...input, _id: '1123456789abcdef01234567' }),
    };
  };
  t.after(() => {
    Course.findById = previousFindById;
    CourseResource.create = previousCreate;
  });

  const res = response();
  await createResource({
    user: { _id: 'instructor-id', role: 'instructor' },
    body: {
      courseId: course._id,
      title: 'Formatted resource',
      description: '<p>Read the <strong>guide</strong>.</p><script>bad()</script>',
      coverImage: 'https://example.test/guide-cover.jpg',
      type: 'link',
      url: 'https://example.test/guide',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.match(createdResource.description, /<strong>guide<\/strong>/);
  assert.doesNotMatch(createdResource.description, /<script|bad\(\)/i);
  assert.equal(createdResource.coverImage, 'https://example.test/guide-cover.jpg');
});

test('course resources accept folder uploads and retain per-file folder paths', async (t) => {
  const originals = {
    courseFindById: Course.findById,
    assetCreate: CourseAsset.create,
    resourceCreate: CourseResource.create,
  };
  const course = {
    _id: '0123456789abcdef01234567',
    instructor: { toString: () => 'instructor-id' },
  };
  const created = [];
  let nextAssetId = 0;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=',
    'base64'
  );
  Course.findById = () => ({ select: async () => course });
  CourseAsset.create = async ({ contentType }) => {
    assert.equal(contentType, 'image/png');
    nextAssetId += 1;
    return { _id: `1123456789abcdef0123456${nextAssetId}` };
  };
  CourseResource.create = async (input) => {
    const resource = {
      ...input,
      _id: `${created.length + 2}123456789abcdef01234567`,
      toObject() { return { ...this }; },
    };
    created.push(resource);
    return resource;
  };
  t.after(() => {
    Course.findById = originals.courseFindById;
    CourseAsset.create = originals.assetCreate;
    CourseResource.create = originals.resourceCreate;
  });

  const res = response();
  await createResource({
    user: { _id: 'instructor-id', role: 'instructor' },
    body: {
      courseId: course._id,
      title: '',
      type: 'file',
      folderPaths: ['Unit 1', 'Unit 2/Lessons'],
    },
    files: [
      { buffer: png, originalname: 'diagram.png', mimetype: 'image/png' },
      { buffer: png, originalname: 'slides.png', mimetype: 'image/png' },
    ],
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.resources.length, 2);
  assert.deepEqual(res.body.resources.map((resource) => resource.file.folderPath), [
    'Unit 1',
    'Unit 2/Lessons',
  ]);
  assert.equal(res.body.resources[0].title, 'diagram.png');
  assert.match(res.body.resources[0].downloadUrl, /\/download$/);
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

test('students without paid course access cannot list or download book resources', async (t) => {
  const previousCourseFindById = Course.findById;
  const previousEnrollmentFindOne = Enrollment.findOne;
  const previousResourceFind = CourseResource.find;
  const previousResourceFindById = CourseResource.findById;
  const courseId = '1123456789abcdef01234567';
  const resourceId = '2123456789abcdef01234567';
  let queriedResources = false;
  Course.findById = () => ({
    select: async () => ({
      _id: courseId,
      instructor: 'instructor-id',
      status: 'published',
      accessType: 'one_time',
    }),
  });
  Enrollment.findOne = async () => null;
  CourseResource.find = () => {
    queriedResources = true;
    return { sort: () => ({ lean: async () => [] }) };
  };
  CourseResource.findById = async () => ({
    _id: resourceId,
    course: courseId,
    type: 'file',
    file: { storageKey: 'asset:private-pdf', originalName: 'book.pdf' },
  });
  t.after(() => {
    Course.findById = previousCourseFindById;
    Enrollment.findOne = previousEnrollmentFindOne;
    CourseResource.find = previousResourceFind;
    CourseResource.findById = previousResourceFindById;
  });

  const user = { _id: 'student-id', role: 'student' };
  const listResponse = response();
  await listResources({
    query: { courseId },
    user,
  }, listResponse, (error) => { throw error; });
  assert.equal(listResponse.statusCode, 403);
  assert.equal(queriedResources, false);

  const downloadResponse = response();
  await downloadResource({
    params: { resourceId },
    user,
  }, downloadResponse, (error) => { throw error; });
  assert.equal(downloadResponse.statusCode, 403);
});

test('students can edit only their own discussion posts', async (t) => {
  const previousFindById = DiscussionPost.findById;
  const previousCourseFindById = Course.findById;
  const previousEnrollmentFindOne = Enrollment.findOne;
  const post = {
    _id: '1123456789abcdef01234567',
    course: '0123456789abcdef01234567',
    author: 'student-id',
    content: 'Old message',
    save: async function save() {},
    populate: async function populate() {},
  };
  DiscussionPost.findById = async () => post;
  Course.findById = () => ({
    select: async () => ({
      _id: post.course,
      instructor: { toString: () => 'instructor-id' },
      accessType: 'free',
    }),
  });
  Enrollment.findOne = async () => ({});
  t.after(() => {
    DiscussionPost.findById = previousFindById;
    Course.findById = previousCourseFindById;
    Enrollment.findOne = previousEnrollmentFindOne;
  });

  const res = response();
  await updateDiscussionPost({
    user: { _id: 'student-id', role: 'student' },
    params: { postId: post._id },
    body: { content: 'Updated message' },
  }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 200);
  assert.equal(post.content, 'Updated message');

  const denied = response();
  await updateDiscussionPost({
    user: { _id: 'another-student', role: 'student' },
    params: { postId: post._id },
    body: { content: 'Unauthorized edit' },
  }, denied, (error) => { throw error; });
  assert.equal(denied.statusCode, 403);
  assert.equal(post.content, 'Updated message');
});

test('students can remove their discussion topic while retaining its replies', async (t) => {
  const previousPostFindById = DiscussionPost.findById;
  const previousPostExists = DiscussionPost.exists;
  const previousCourseFindById = Course.findById;
  const previousEnrollmentFindOne = Enrollment.findOne;
  const post = {
    _id: '1123456789abcdef01234567',
    course: '0123456789abcdef01234567',
    author: 'student-id',
    parent: null,
    content: 'Original topic',
    save: async function save() {},
  };
  DiscussionPost.findById = async () => post;
  DiscussionPost.exists = async () => true;
  Course.findById = () => ({
    select: async () => ({
      _id: post.course,
      instructor: { toString: () => 'instructor-id' },
      accessType: 'free',
    }),
  });
  Enrollment.findOne = async () => ({});
  t.after(() => {
    DiscussionPost.findById = previousPostFindById;
    DiscussionPost.exists = previousPostExists;
    Course.findById = previousCourseFindById;
    Enrollment.findOne = previousEnrollmentFindOne;
  });

  const res = response();
  await deleteDiscussionPost({
    user: { _id: 'student-id', role: 'student' },
    params: { postId: post._id },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.ok(post.deletedAt instanceof Date);
  assert.equal(post.content, 'This discussion was removed by its author.');
});

test('discussion mutation IDs return the original post and reject changed payloads', async (t) => {
  const originals = {
    courseFindById: Course.findById,
    enrollmentFindOne: Enrollment.findOne,
    postFindOne: DiscussionPost.findOne,
    postCreate: DiscussionPost.create,
  };
  const courseId = '0123456789abcdef01234567';
  const authorId = '1123456789abcdef01234567';
  const mutationId = '550e8400-e29b-41d4-a716-446655440000';
  let savedPost = null;
  let creates = 0;
  Course.findById = () => ({
    select: async () => ({
      _id: courseId,
      instructor: { toString: () => 'instructor-id' },
      status: 'published',
      accessType: 'free',
    }),
  });
  Enrollment.findOne = async () => ({});
  DiscussionPost.findOne = async () => savedPost;
  DiscussionPost.create = async (input) => {
    creates += 1;
    savedPost = {
      ...input,
      _id: '2123456789abcdef01234567',
      populate: async () => {},
    };
    return savedPost;
  };
  t.after(() => {
    Course.findById = originals.courseFindById;
    Enrollment.findOne = originals.enrollmentFindOne;
    DiscussionPost.findOne = originals.postFindOne;
    DiscussionPost.create = originals.postCreate;
  });

  const request = {
    user: { _id: authorId, role: 'student' },
    body: { courseId, content: 'Offline post', clientMutationId: mutationId },
  };
  const created = response();
  await createDiscussionPost(request, created, (error) => { throw error; });
  assert.equal(created.statusCode, 201);
  assert.equal(creates, 1);

  const replay = response();
  await createDiscussionPost(request, replay, (error) => { throw error; });
  assert.equal(replay.statusCode, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(creates, 1);

  const conflict = response();
  await createDiscussionPost({
    ...request,
    body: { ...request.body, content: 'Different post' },
  }, conflict, (error) => { throw error; });
  assert.equal(conflict.statusCode, 409);
  assert.equal(creates, 1);
});

test('students cannot submit assignments after the due date', async (t) => {
  const previousAssignmentFindById = Assignment.findById;
  const previousCourseFindById = Course.findById;
  const previousEnrollmentFindOne = Enrollment.findOne;
  const previousSubmissionFindOne = AssignmentSubmission.findOne;
  const assignment = {
    _id: '1123456789abcdef01234567',
    course: '0123456789abcdef01234567',
    dueAt: new Date(Date.now() - 1000),
  };
  Assignment.findById = async () => assignment;
  Course.findById = () => ({
    select: async () => ({
      _id: assignment.course,
      instructor: { toString: () => 'instructor-id' },
      accessType: 'free',
    }),
  });
  Enrollment.findOne = async () => ({});
  AssignmentSubmission.findOne = async () => null;
  t.after(() => {
    Assignment.findById = previousAssignmentFindById;
    Course.findById = previousCourseFindById;
    Enrollment.findOne = previousEnrollmentFindOne;
    AssignmentSubmission.findOne = previousSubmissionFindOne;
  });

  const res = response();
  await submitAssignment({
    user: { _id: 'student-id', role: 'student' },
    params: { assignmentId: assignment._id },
    body: { text: 'My submission' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /deadline has passed/);
});

test('assignment submission mutation IDs replay successfully after the deadline', async (t) => {
  const originals = {
    assignmentFindById: Assignment.findById,
    courseFindById: Course.findById,
    enrollmentFindOne: Enrollment.findOne,
    submissionFindOne: AssignmentSubmission.findOne,
  };
  const assignmentId = '0123456789abcdef01234567';
  const courseId = '1123456789abcdef01234567';
  const studentId = '2123456789abcdef01234567';
  const mutationId = '550e8400-e29b-41d4-a716-446655440000';
  const requestFingerprint = crypto.createHash('sha256')
    .update('Already submitted')
    .update('\0')
    .digest('hex');
  const existing = {
    _id: '3123456789abcdef01234567',
    assignment: assignmentId,
    student: studentId,
    clientMutationId: mutationId,
    requestFingerprint,
    text: 'Already submitted',
    toObject() {
      return { ...this };
    },
  };
  Assignment.findById = async () => ({
    _id: assignmentId,
    course: courseId,
    dueAt: new Date(Date.now() - 1000),
  });
  Course.findById = () => ({
    select: async () => ({
      _id: courseId,
      instructor: { toString: () => 'instructor-id' },
      status: 'published',
      accessType: 'free',
    }),
  });
  Enrollment.findOne = async () => ({});
  AssignmentSubmission.findOne = async () => existing;
  t.after(() => {
    Assignment.findById = originals.assignmentFindById;
    Course.findById = originals.courseFindById;
    Enrollment.findOne = originals.enrollmentFindOne;
    AssignmentSubmission.findOne = originals.submissionFindOne;
  });

  const res = response();
  await submitAssignment({
    user: { _id: studentId, role: 'student' },
    params: { assignmentId },
    body: { text: 'Already submitted', clientMutationId: mutationId },
  }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.replayed, true);
  assert.equal(res.body.submission.requestFingerprint, undefined);

  const changed = response();
  await submitAssignment({
    user: { _id: studentId, role: 'student' },
    params: { assignmentId },
    body: { text: 'Changed content', clientMutationId: mutationId },
  }, changed, (error) => { throw error; });
  assert.equal(changed.statusCode, 409);
});

test('offline sync idempotency indexes are partial and scoped to their author', () => {
  const discussionIndex = DiscussionPost.schema.indexes().find(([keys]) => (
    keys.author === 1 && keys.clientMutationId === 1
  ));
  const submissionIndex = AssignmentSubmission.schema.indexes().find(([keys]) => (
    keys.student === 1 && keys.clientMutationId === 1
  ));
  assert.equal(discussionIndex[1].unique, true);
  assert.deepEqual(discussionIndex[1].partialFilterExpression, {
    clientMutationId: { $type: 'string' },
  });
  assert.equal(submissionIndex[1].unique, true);
  assert.deepEqual(submissionIndex[1].partialFilterExpression, {
    clientMutationId: { $type: 'string' },
  });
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
