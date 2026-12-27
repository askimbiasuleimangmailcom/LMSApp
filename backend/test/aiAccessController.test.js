const test = require('node:test');
const assert = require('node:assert/strict');
const AdminAuditLog = require('../models/AdminAuditLog');
const RolePermission = require('../models/RolePermission');
const SchoolClass = require('../models/SchoolClass');
const SchoolStudent = require('../models/SchoolStudent');
const User = require('../models/User');
const { getUserAIAccess, saveUserAIAccess } = require('../controllers/aiAccessController');
const requireAIActionPermission = require('../middleware/aiFeaturePermission');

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

test('Sub Admin can disable one learner AI task and the permission change is audited', async (t) => {
  const originals = {
    findById: User.findById,
    roleFindOne: RolePermission.findOne,
    auditCreate: AdminAuditLog.create,
  };
  const target = {
    _id: '0123456789abcdef01234567',
    name: 'Student',
    email: 'student@example.test',
    role: 'student',
    permissionOverrides: [],
    save: async () => {},
  };
  let auditEntry;
  User.findById = async () => target;
  RolePermission.findOne = () => ({ lean: async () => null });
  AdminAuditLog.create = async (entry) => { auditEntry = entry; };
  t.after(() => {
    User.findById = originals.findById;
    RolePermission.findOne = originals.roleFindOne;
    AdminAuditLog.create = originals.auditCreate;
  });

  const res = response();
  await saveUserAIAccess({
    user: { _id: '1123456789abcdef01234567', name: 'Sub Admin', email: 'admin@example.test', role: 'admin' },
    params: { userId: target._id },
    body: { permissions: { 'ai.feature.quiz': false } },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.permissions['ai.feature.quiz'], false);
  assert.equal(target.permissionOverrides[0].allowed, false);
  assert.equal(auditEntry.action, 'ai.permissions.updated');
});

test('delegated AI controls cannot re-enable a feature disabled by the Super Admin', async (t) => {
  const originalFindById = User.findById;
  const originalRoleFindOne = RolePermission.findOne;
  let saved = false;
  User.findById = async () => ({
    _id: '0123456789abcdef01234567',
    name: 'Student',
    email: 'student@example.test',
    role: 'student',
    permissionOverrides: [],
    save: async () => { saved = true; },
  });
  RolePermission.findOne = () => ({
    lean: async () => ({ permissions: [{ key: 'ai.feature.quiz', allowed: false }] }),
  });
  t.after(() => {
    User.findById = originalFindById;
    RolePermission.findOne = originalRoleFindOne;
  });

  const res = response();
  await saveUserAIAccess({
    user: { _id: '1123456789abcdef01234567', name: 'Sub Admin', email: 'admin@example.test', role: 'admin' },
    params: { userId: '0123456789abcdef01234567' },
    body: { permissions: { 'ai.feature.quiz': true } },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(saved, false);
});

test('instructors cannot access AI settings for a student outside their assigned classes', async (t) => {
  const originals = { findById: User.findById, classFind: SchoolClass.find, studentFind: SchoolStudent.find };
  User.findById = async () => ({
    _id: '0123456789abcdef01234567',
    role: 'student',
    profile: {},
  });
  SchoolClass.find = () => ({ select: () => ({ lean: async () => [] }) });
  SchoolStudent.find = () => ({ select: () => ({ limit: () => ({ lean: async () => [] }) }) });
  t.after(() => {
    User.findById = originals.findById;
    SchoolClass.find = originals.classFind;
    SchoolStudent.find = originals.studentFind;
  });

  const res = response();
  await getUserAIAccess({
    user: { _id: '1123456789abcdef01234567', role: 'instructor' },
    params: { userId: '0123456789abcdef01234567' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 404);
});

test('AI feature middleware rejects a disabled task and lets invalid actions reach controller validation', async (t) => {
  const originalRoleFindOne = RolePermission.findOne;
  RolePermission.findOne = () => ({ lean: async () => ({ permissions: [{ key: 'ai.feature.quiz', allowed: false }] }) });
  t.after(() => { RolePermission.findOne = originalRoleFindOne; });

  let nextCalled = false;
  const res = response();
  await requireAIActionPermission({
    user: { role: 'student', permissionOverrides: [] },
    body: { action: 'quiz' },
  }, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);

  await requireAIActionPermission({
    user: { role: 'student', permissionOverrides: [] },
    body: { action: 'unknown-task' },
  }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});
