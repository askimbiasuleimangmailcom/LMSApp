const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const AdminAuditLog = require('../models/AdminAuditLog');
const { resetUserTwoFactor } = require('../controllers/adminController');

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

test('Super Admin reset clears factors and records an audit event', async (t) => {
  const originalFindById = User.findById;
  const originalAuditCreate = AdminAuditLog.create;
  const user = {
    _id: '0123456789abcdef01234567',
    name: 'Learner',
    email: 'learner@example.test',
    role: 'student',
    isActive: true,
    avatar: '',
    createdAt: new Date(),
    twoFactorMethods: ['totp', 'email'],
    twoFactorSetupRequired: false,
    twoFactorTotpSecret: 'encrypted-secret',
    twoFactorPendingTotpSecret: 'encrypted-pending-secret',
    twoFactorLastTotpStep: 20,
    twoFactorEmailCodeHash: 'code-hash',
    twoFactorEmailCodeExpiresAt: new Date(),
    twoFactorEmailCodePurpose: 'remove',
    twoFactorEmailCodeAttempts: 3,
    twoFactorEmailLastSentAt: new Date(),
    twoFactorChallengeId: 'challenge-id',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeAttempts: 2,
    twoFactorChallengeExpiresAt: new Date(),
    save: async () => {},
  };
  let audit;
  User.findById = () => ({ select: async () => user });
  AdminAuditLog.create = async (entry) => { audit = entry; return entry; };
  t.after(() => {
    User.findById = originalFindById;
    AdminAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await resetUserTwoFactor({
    params: { userId: user._id },
    user: {
      _id: '1123456789abcdef01234567',
      name: 'Super Admin',
      email: 'admin@example.test',
      role: 'superadmin',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(user.twoFactorMethods, []);
  assert.equal(user.twoFactorSetupRequired, true);
  assert.equal(user.twoFactorTotpSecret, '');
  assert.equal(user.twoFactorPendingTotpSecret, '');
  assert.equal(user.twoFactorEmailCodeHash, '');
  assert.equal(user.twoFactorChallengeId, '');
  assert.equal(user.twoFactorChallengeAttempts, 0);
  assert.equal(audit.action, 'user.two_factor_reset');
  assert.equal(res.body.user.twoFactorSetupRequired, true);
  assert.equal(Object.hasOwn(res.body.user, 'twoFactorTotpSecret'), false);
});
