const test = require('node:test');
const assert = require('node:assert/strict');
const AIConversation = require('../models/AIConversation');
const { getConversationMessages, listStudentConversations } = require('../controllers/aiConversationController');

test('AI conversations support role-specific administrator assistants', async () => {
  for (const [role, action] of [
    ['admin', 'admin_assistant'],
    ['superadmin', 'platform_assistant'],
  ]) {
    const conversation = new AIConversation({
      owner: '0123456789abcdef01234567',
      role,
      action,
      provider: 'gemini',
      title: 'Administrative AI help',
    });

    await assert.doesNotReject(conversation.validate());
  }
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

test('conversation message lookup is scoped to the signed-in owner and role', async (t) => {
  const originalFindOne = AIConversation.findOne;
  let filter;
  AIConversation.findOne = (query) => {
    filter = query;
    return { lean: async () => null };
  };
  t.after(() => { AIConversation.findOne = originalFindOne; });

  const res = response();
  await getConversationMessages({
    params: { conversationId: '0123456789abcdef01234567' },
    query: {},
    user: { _id: 'student-id', role: 'student' },
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, {
    _id: '0123456789abcdef01234567',
    owner: 'student-id',
    role: 'student',
  });
  assert.equal(res.statusCode, 404);
});

test('administrator conversation listing queries student histories only', async (t) => {
  const originalFind = AIConversation.find;
  const originalCountDocuments = AIConversation.countDocuments;
  let filter;
  AIConversation.find = (query) => {
    filter = query;
    const chain = {
      populate() { return this; },
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => [],
    };
    return chain;
  };
  AIConversation.countDocuments = async () => 0;
  t.after(() => {
    AIConversation.find = originalFind;
    AIConversation.countDocuments = originalCountDocuments;
  });

  const res = response();
  await listStudentConversations({
    query: { page: '1', studentId: '0123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, {
    role: 'student',
    owner: '0123456789abcdef01234567',
  });
  assert.deepEqual(res.body.conversations, []);
});

test('administrator conversation filter rejects malformed learner IDs', async () => {
  const res = response();
  await listStudentConversations({
    query: { studentId: 'not-an-id' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Invalid student ID');
});
