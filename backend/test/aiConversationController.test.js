const test = require('node:test');
const assert = require('node:assert/strict');
const AIConversation = require('../models/AIConversation');
const {
  getConversationMessages,
  listConversations,
  listStudentConversations,
  updateConversation,
} = require('../controllers/aiConversationController');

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
    assert.equal(conversation.isPinned, false);
    assert.equal(conversation.isArchived, false);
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

test('conversation listing filters archived items and orders pinned chats first', async (t) => {
  const originalFind = AIConversation.find;
  const originalCountDocuments = AIConversation.countDocuments;
  let filter;
  let sort;
  AIConversation.find = (query) => {
    filter = query;
    return {
      sort(value) { sort = value; return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => [],
    };
  };
  AIConversation.countDocuments = async () => 0;
  t.after(() => {
    AIConversation.find = originalFind;
    AIConversation.countDocuments = originalCountDocuments;
  });

  const res = response();
  await listConversations({
    query: { page: '1', archived: 'true' },
    user: { _id: 'student-id', role: 'student' },
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, {
    owner: 'student-id',
    role: 'student',
    isArchived: true,
  });
  assert.deepEqual(sort, { isPinned: -1, updatedAt: -1, _id: -1 });
  assert.equal(res.statusCode, 200);
});

test('active conversation listing includes older records without archive fields', async (t) => {
  const originalFind = AIConversation.find;
  const originalCountDocuments = AIConversation.countDocuments;
  let filter;
  AIConversation.find = (query) => {
    filter = query;
    return {
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => [],
    };
  };
  AIConversation.countDocuments = async () => 0;
  t.after(() => {
    AIConversation.find = originalFind;
    AIConversation.countDocuments = originalCountDocuments;
  });

  const res = response();
  await listConversations({
    query: { page: '1', archived: 'false' },
    user: { _id: 'student-id', role: 'student' },
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, {
    owner: 'student-id',
    role: 'student',
    isArchived: { $ne: true },
  });
  assert.equal(res.statusCode, 200);
});

test('conversation updates are owner-scoped and persist supported fields', async (t) => {
  const originalFindOne = AIConversation.findOne;
  let filter;
  const conversation = {
    title: 'Old title',
    isPinned: false,
    isArchived: false,
    async save() {},
  };
  AIConversation.findOne = async (query) => {
    filter = query;
    return conversation;
  };
  t.after(() => { AIConversation.findOne = originalFindOne; });

  const res = response();
  await updateConversation({
    params: { conversationId: '0123456789abcdef01234567' },
    user: { _id: 'student-id', role: 'student' },
    body: { title: '  Solar course  ', isPinned: true, isArchived: true },
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, {
    _id: '0123456789abcdef01234567',
    owner: 'student-id',
    role: 'student',
  });
  assert.equal(conversation.title, 'Solar course');
  assert.equal(conversation.isPinned, true);
  assert.equal(conversation.isArchived, true);
  assert.equal(res.statusCode, 200);
});

test('conversation updates reject invalid titles, flag types, and unknown fields', async () => {
  for (const body of [
    { title: '  ' },
    { isPinned: 'true' },
    { owner: 'other-user' },
  ]) {
    const res = response();
    await updateConversation({
      params: { conversationId: '0123456789abcdef01234567' },
      user: { _id: 'student-id', role: 'student' },
      body,
    }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 400);
  }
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
