const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const User = require('../models/User');
const AdminAuditLog = require('../models/AdminAuditLog');
const { encryptSecret, hashEmailCode } = require('../services/twoFactorService');
const {
  beginSetup,
  removeMethod,
  sendAuthenticatorRecoveryCode,
  verifyCode,
  verifyAuthenticatorRecoveryCode,
} = require('../controllers/twoFactorController');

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

test('already-enabled method during required setup routes to login verification', async (t) => {
  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-existing-factor';
  t.after(() => {
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  const user = {
    _id: '0123456789abcdef01234567',
    twoFactorMethods: ['totp'],
    twoFactorChallengeId: 'setup-challenge',
    twoFactorChallengeAttempts: 2,
    twoFactorChallengePurpose: 'setup',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    save: async () => {},
  };
  const res = response();
  await beginSetup({
    body: { method: 'totp' },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_setup',
  }, res, (error) => { throw error; });

  const decoded = jwt.verify(res.body.challengeToken, process.env.JWT_SECRET);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.requiresTwoFactor, true);
  assert.deepEqual(res.body.methods, ['totp']);
  assert.equal(decoded.purpose, 'two_factor_login');
  assert.equal(user.twoFactorChallengeId, decoded.jti);
  assert.equal(user.twoFactorChallengePurpose, 'login');
  assert.equal(user.twoFactorChallengeAttempts, 0);
});

test('invalid TOTP cannot complete authenticator enrollment', async (t) => {
  const previousKey = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 8).toString('base64');
  t.after(() => {
    if (previousKey === undefined) delete process.env.TWO_FACTOR_ENCRYPTION_KEY;
    else process.env.TWO_FACTOR_ENCRYPTION_KEY = previousKey;
  });

  const user = {
    twoFactorMethods: [],
    twoFactorPendingTotpSecret: encryptSecret(speakeasy.generateSecret({ length: 20 }).base32),
    twoFactorTotpSecret: '',
    twoFactorLastTotpStep: 0,
    save: async () => {},
  };
  const res = response();
  await verifyCode({
    body: { method: 'totp', code: 'not-a-code' },
    twoFactorUser: user,
    twoFactorPurpose: 'authenticated',
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(user.twoFactorMethods, []);
  assert.equal(user.twoFactorTotpSecret, '');
});

test('failed login factor attempts are counted against the challenge', async (t) => {
  const originalUpdateOne = User.updateOne;
  const previousKey = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  const updates = [];
  User.updateOne = async (...args) => {
    updates.push(args);
    return { matchedCount: 1 };
  };
  t.after(() => {
    User.updateOne = originalUpdateOne;
    if (previousKey === undefined) delete process.env.TWO_FACTOR_ENCRYPTION_KEY;
    else process.env.TWO_FACTOR_ENCRYPTION_KEY = previousKey;
  });

  const user = {
    _id: '0123456789abcdef01234567',
    twoFactorMethods: ['totp'],
    twoFactorTotpSecret: encryptSecret(speakeasy.generateSecret({ length: 20 }).base32),
    twoFactorLastTotpStep: 0,
    twoFactorChallengeId: 'challenge-id',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
  };
  const res = response();
  await verifyCode({
    body: { method: 'totp', code: 'not-a-code' },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /invalid or expired/);
  assert.equal(updates.length, 1);
  assert.equal(updates[0][1].$inc.twoFactorChallengeAttempts, 1);
});

test('the fifth failed challenge factor invalidates the challenge', async (t) => {
  const originalUpdateOne = User.updateOne;
  const previousKey = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 11).toString('base64');
  const updates = [];
  User.updateOne = async (...args) => {
    updates.push(args);
    return { matchedCount: args[0].twoFactorChallengeAttempts.$gte ? 1 : 0 };
  };
  t.after(() => {
    User.updateOne = originalUpdateOne;
    if (previousKey === undefined) delete process.env.TWO_FACTOR_ENCRYPTION_KEY;
    else process.env.TWO_FACTOR_ENCRYPTION_KEY = previousKey;
  });

  const user = {
    _id: '0123456789abcdef01234567',
    twoFactorMethods: ['totp'],
    twoFactorTotpSecret: encryptSecret(speakeasy.generateSecret({ length: 20 }).base32),
    twoFactorLastTotpStep: 0,
    twoFactorChallengeId: 'challenge-id',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 4,
  };
  const res = response();
  await verifyCode({
    body: { method: 'totp', code: 'not-a-code' },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /Too many verification attempts/);
  assert.equal(updates.length, 2);
  assert.equal(updates[1][1].$set.twoFactorChallengeId, '');
});

test('a valid TOTP consumes its login challenge before issuing a session', async (t) => {
  const originalUpdateOne = User.updateOne;
  const previousKey = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 10).toString('base64');
  process.env.JWT_SECRET = 'test-jwt-secret-for-two-factor';
  let update;
  User.updateOne = async (filter, changes) => {
    update = { filter, changes };
    return { matchedCount: 1 };
  };
  t.after(() => {
    User.updateOne = originalUpdateOne;
    if (previousKey === undefined) delete process.env.TWO_FACTOR_ENCRYPTION_KEY;
    else process.env.TWO_FACTOR_ENCRYPTION_KEY = previousKey;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  const secret = speakeasy.generateSecret({ length: 20 }).base32;
  const currentStep = Math.floor(Date.now() / 30_000);
  const user = {
    _id: '0123456789abcdef01234567',
    name: 'Learner',
    email: 'learner@example.test',
    role: 'student',
    avatar: '',
    createdAt: new Date(),
    twoFactorMethods: ['totp'],
    twoFactorTotpSecret: encryptSecret(secret),
    twoFactorLastTotpStep: currentStep - 2,
    twoFactorChallengeId: 'challenge-id',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
  };
  const code = speakeasy.totp({ secret, encoding: 'base32' });
  const res = response();
  await verifyCode({
    body: { method: 'totp', code },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token);
  assert.equal(update.filter.twoFactorChallengeId, 'challenge-id');
  assert.equal(update.changes.$set.twoFactorChallengeId, '');
  assert.equal(update.changes.$set.twoFactorSetupRequired, false);
  assert.ok(update.changes.$set.twoFactorLastTotpStep >= currentStep - 1);

  user.twoFactorChallengeId = 'second-challenge';
  user.twoFactorChallengePurpose = 'login';
  user.twoFactorChallengeExpiresAt = new Date(Date.now() + 60_000);
  const replayRes = response();
  await verifyCode({
    body: { method: 'totp', code },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, replayRes, (error) => { throw error; });
  assert.equal(replayRes.statusCode, 401);
  assert.equal(replayRes.body.token, undefined);
});

test('only a Super Admin with an authenticator-only login challenge can request recovery email', async (t) => {
  const originalSend = require('../services/emailService').sendTwoFactorCode;
  const emailService = require('../services/emailService');
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-recovery';
  let sentMessage;
  emailService.sendTwoFactorCode = async (message) => { sentMessage = message; };
  t.after(() => {
    emailService.sendTwoFactorCode = originalSend;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const user = {
    _id: '4123456789abcdef01234567',
    name: 'Super Admin',
    email: 'owner@example.test',
    role: 'superadmin',
    twoFactorMethods: ['totp'],
    twoFactorChallengeId: 'login-challenge',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailLastSentAt: null,
    save: async () => {},
  };
  const res = response();
  await sendAuthenticatorRecoveryCode({
    body: { challengeToken: 'password-verified-challenge' },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(user.twoFactorEmailCodePurpose, 'recovery');
  assert.equal(sentMessage.email, user.email);
  assert.equal(sentMessage.purpose, 'authenticator recovery');

  const nonSuperAdminRes = response();
  await sendAuthenticatorRecoveryCode({
    twoFactorUser: { ...user, role: 'admin' },
    twoFactorPurpose: 'two_factor_login',
  }, nonSuperAdminRes, (error) => { throw error; });
  assert.equal(nonSuperAdminRes.statusCode, 403);
  assert.equal(sentMessage.email, user.email);
});

test('valid recovery email code clears old factors and issues a setup challenge', async (t) => {
  const originalUpdateOne = User.updateOne;
  const originalAuditCreate = AdminAuditLog.create;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-recovery';
  let update;
  let audit;
  User.updateOne = async (filter, changes) => {
    update = { filter, changes };
    return { matchedCount: 1 };
  };
  AdminAuditLog.create = async (entry) => { audit = entry; return entry; };
  t.after(() => {
    User.updateOne = originalUpdateOne;
    AdminAuditLog.create = originalAuditCreate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const code = '024681';
  const user = {
    _id: '5123456789abcdef01234567',
    name: 'Super Admin',
    email: 'owner@example.test',
    role: 'superadmin',
    isActive: true,
    avatar: '',
    createdAt: new Date(),
    twoFactorMethods: ['totp'],
    twoFactorTotpSecret: 'encrypted-secret',
    twoFactorPendingTotpSecret: '',
    twoFactorChallengeId: 'login-challenge',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailCodeHash: hashEmailCode(code),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'recovery',
    twoFactorEmailCodeAttempts: 0,
  };
  const res = response();
  await verifyAuthenticatorRecoveryCode({
    body: { code },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, res, (error) => { throw error; });

  const setupChallenge = jwt.verify(res.body.challengeToken, process.env.JWT_SECRET);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.requiresTwoFactorSetup, true);
  assert.equal(setupChallenge.purpose, 'two_factor_setup');
  assert.deepEqual(res.body.user.twoFactorMethods, []);
  assert.equal(update.filter.twoFactorEmailCodePurpose, 'recovery');
  assert.deepEqual(update.changes.$set.twoFactorMethods, []);
  assert.equal(update.changes.$set.twoFactorSetupRequired, true);
  assert.equal(update.changes.$set.twoFactorTotpSecret, '');
  assert.equal(update.changes.$set.twoFactorChallengePurpose, 'setup');
  assert.equal(audit.action, 'user.two_factor_recovery_reset');
});

test('incorrect recovery email code does not reset Super Admin factors', async (t) => {
  const originalUpdateOne = User.updateOne;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-recovery';
  let update;
  User.updateOne = async (filter, changes) => {
    update = { filter, changes };
    return { matchedCount: 1 };
  };
  t.after(() => {
    User.updateOne = originalUpdateOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const user = {
    _id: '6123456789abcdef01234567',
    role: 'superadmin',
    twoFactorMethods: ['totp'],
    twoFactorChallengeId: 'login-challenge',
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailCodeHash: hashEmailCode('135790'),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'recovery',
    twoFactorEmailCodeAttempts: 0,
    save: async () => {},
  };
  const res = response();
  await verifyAuthenticatorRecoveryCode({
    body: { code: '000000' },
    twoFactorUser: user,
    twoFactorPurpose: 'two_factor_login',
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.requiresTwoFactorSetup, undefined);
  assert.deepEqual(user.twoFactorMethods, ['totp']);
  assert.equal(update.changes.$inc.twoFactorChallengeAttempts, 1);
});

test('removing email clears its resend cooldown for a later re-enrollment', async (t) => {
  const originalFindById = User.findById;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-email-removal';
  const user = {
    _id: '7123456789abcdef01234567',
    role: 'superadmin',
    twoFactorMethods: ['totp', 'email'],
    twoFactorEmailCodeHash: hashEmailCode('246810'),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'remove',
    twoFactorEmailCodeAttempts: 0,
    twoFactorEmailLastSentAt: new Date(),
    comparePassword: async (password) => password === 'current-password',
    save: async () => {},
  };
  User.findById = () => ({ select: async () => user });
  t.after(() => {
    User.findById = originalFindById;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const res = response();
  await removeMethod({
    body: { method: 'email', password: 'current-password', code: '246810' },
    user: { _id: user._id },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(user.twoFactorMethods, ['totp']);
  assert.equal(user.twoFactorEmailLastSentAt, null);
});
