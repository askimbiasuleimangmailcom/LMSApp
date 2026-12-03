const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const { getProviders, generate } = require('../controllers/aiController');

test('Microsoft Copilot SDK can be loaded by the backend', async () => {
  const { CopilotClient } = await import('@microsoft/copilot-sdk');
  assert.equal(typeof CopilotClient, 'function');
});

const request = (role, body) => ({
  user: { _id: 'student-or-instructor-id', role },
  body,
});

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

test('Gemini provider is displayed as Kimbi', () => {
  const res = response();
  getProviders({}, res);

  assert.equal(res.body.providers.find((provider) => provider.id === 'gemini').name, 'Kimbi');
});

test('AI actions are restricted to each authenticated role', async () => {
  const cases = [
    ['student', 'admin_assistant'],
    ['student', 'platform_assistant'],
    ['instructor', 'admin_assistant'],
    ['admin', 'tutor'],
    ['admin', 'platform_assistant'],
    ['superadmin', 'admin_assistant'],
  ];

  for (const [role, action] of cases) {
    const res = response();
    await generate(request(role, {
      action,
      provider: 'gemini',
      message: 'Help me with this request.',
    }), res, (error) => { throw error; });

    assert.equal(res.statusCode, 403, `${role} should not use ${action}`);
  }
});

test('Sub Admin and Super Admin assistant actions are accepted for their roles', async (t) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  for (const [role, action] of [
    ['admin', 'admin_assistant'],
    ['superadmin', 'platform_assistant'],
  ]) {
    const res = response();
    await generate(request(role, {
      action,
      provider: 'gemini',
      message: 'Help me with this request.',
    }), res, (error) => { throw error; });

    assert.equal(res.statusCode, 503, `${role} should pass role validation before provider availability`);
  }
});

test('student AI tools reject course content when the student is not enrolled', async (t) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  const course = {
    _id: '0123456789abcdef01234567',
    instructor: { toString: () => 'instructor-id' },
    lessons: [],
  };
  const originalFindById = Course.findById;
  const originalFindOne = Enrollment.findOne;
  Course.findById = () => ({ select: async () => course });
  Enrollment.findOne = () => ({ select: async () => null });
  t.after(() => {
    Course.findById = originalFindById;
    Enrollment.findOne = originalFindOne;
  });

  const res = response();
  await generate(request('student', {
    action: 'tutor',
    provider: 'gemini',
    courseId: course._id,
    message: 'Explain this course.',
  }), res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, 'Enroll in this course to use its AI learning tools');
});

test('instructors cannot generate drafts from another instructor course', async (t) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  const course = {
    _id: '0123456789abcdef01234567',
    instructor: { toString: () => 'different-instructor-id' },
    lessons: [],
  };
  const originalFindById = Course.findById;
  Course.findById = () => ({ select: async () => course });
  t.after(() => { Course.findById = originalFindById; });

  const res = response();
  await generate(request('instructor', {
    action: 'instructor_draft',
    provider: 'gemini',
    courseId: course._id,
    topic: 'Draft a lesson',
  }), res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, 'You can only use AI with your own courses');
});
