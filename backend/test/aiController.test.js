const test = require('node:test');
const assert = require('node:assert/strict');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const AIConversation = require('../models/AIConversation');
const AIMessage = require('../models/AIMessage');
const { getProviders, generate } = require('../controllers/aiController');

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
    ['student', 'timetable_draft'],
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

test('live LMS record snapshots require an explicit boolean and an enabled role capability', async () => {
  const invalid = response();
  await generate(request('student', {
    action: 'tutor',
    provider: 'gemini',
    includeLiveData: 'yes',
  }), invalid, (error) => { throw error; });
  assert.equal(invalid.statusCode, 400);

  const unauthorized = response();
  await generate(request('student', {
    action: 'tutor',
    provider: 'gemini',
    includeLiveData: true,
  }), unauthorized, (error) => { throw error; });
  assert.equal(unauthorized.statusCode, 403);
});

test('AI attachment input is bounded and validated before provider requests', async (t) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  const invalidAttachments = [
    { name: 'notes.txt', text: 'Notes' },
    Array.from({ length: 4 }, (_, index) => ({ name: `file-${index}.txt`, text: 'Notes' })),
    [{ name: 'empty.txt', text: '   ' }],
    [{ name: 'large.txt', text: 'x'.repeat(40001) }],
    [
      { name: 'first.txt', text: 'x'.repeat(30001) },
      { name: 'second.txt', text: 'y'.repeat(30000) },
    ],
  ];

  for (const attachments of invalidAttachments) {
    const res = response();
    await generate(request('admin', {
      action: 'admin_assistant',
      provider: 'gemini',
      message: 'Help me with this request.',
      attachments,
    }), res, (error) => { throw error; });
    assert.equal(res.statusCode, 400);
  }

  const validResponse = response();
  await generate(request('admin', {
    action: 'admin_assistant',
    provider: 'gemini',
    message: 'Help me with this request.',
    attachments: [{ name: 'folder/notes.txt', text: 'Useful notes' }],
  }), validResponse, (error) => { throw error; });
  assert.equal(validResponse.statusCode, 503);
});

test('AI accepts expanded pasted and uploaded content within bounded request limits', async (t) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  const accepted = response();
  await generate(request('admin', {
    action: 'admin_assistant',
    provider: 'gemini',
    message: 'A'.repeat(20000),
    attachments: [
      { name: 'first.txt', text: 'x'.repeat(30000) },
      { name: 'second.txt', text: 'y'.repeat(30000) },
    ],
  }), accepted, (error) => { throw error; });
  assert.equal(accepted.statusCode, 503);

  const rejected = response();
  await generate(request('admin', {
    action: 'admin_assistant',
    provider: 'gemini',
    message: 'A'.repeat(20001),
  }), rejected, (error) => { throw error; });
  assert.equal(rejected.statusCode, 400);
});

test('AI conversation records accept expanded user prompts', async () => {
  const message = new AIMessage({
    conversation: '0123456789abcdef01234567',
    prompt: 'x'.repeat(20000),
    response: 'Helpful response',
    provider: 'gemini',
  });
  await assert.doesNotReject(message.validate());
});

test('AI conversation records accept timetable draft actions', async () => {
  const conversation = new AIConversation({
    owner: '0123456789abcdef01234567',
    role: 'instructor',
    action: 'timetable_draft',
    provider: 'gemini',
    title: 'Weekly timetable draft',
  });

  await assert.doesNotReject(conversation.validate());
});

test('Sub Admin and Super Admin assistant actions are accepted for their roles', async (t) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  test('staff can request timetable drafts but students cannot use the staff-only action', async (t) => {
    const originalApiKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    t.after(() => {
      if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = originalApiKey;
    });

    for (const role of ['instructor', 'admin', 'superadmin']) {
      const res = response();
      await generate(request(role, {
        action: 'timetable_draft',
        provider: 'gemini',
        message: 'Draft a weekly timetable for Grade 6.',
      }), res, (error) => { throw error; });
      assert.equal(res.statusCode, 503, `${role} should pass role validation before provider availability`);
    }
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
