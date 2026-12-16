const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const emailService = require('../services/emailService');
const { hashEmailCode } = require('../services/twoFactorService');
const {
  requestEmailLoginCode,
  verifyEmailLoginCode,
} = require('../controllers/authController');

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

const restore = (t, originals) => {
  t.after(() => {
    for (const [object, key, value] of originals) object[key] = value;
  });
};

test('email sign-in request sends a generic student-only code response', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [User, 'updateOne', User.updateOne],
    [emailService, 'sendTwoFactorCode', emailService.sendTwoFactorCode],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const user = {
    _id: '0123456789abcdef01234567',
    email: 'learner@example.test',
    role: 'student',
    isActive: true,
  };
  let sentMessage;
  User.findOne = () => ({ select: async () => user });
  User.updateOne = async (filter, update) => {
    assert.equal(filter.role, 'student');
    Object.assign(user, update.$set);
    return { matchedCount: 1 };
  };
  emailService.sendTwoFactorCode = async (message) => { sentMessage = message; };

  const res = response();
  await requestEmailLoginCode(
    { body: { email: ' Learner@Example.Test ' } },
    res,
    (error) => { throw error; }
  );

  const challenge = jwt.verify(res.body.challengeToken, process.env.JWT_SECRET);
  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /If an active student account exists/);
  assert.equal(sentMessage.email, user.email);
  assert.equal(sentMessage.purpose, 'passwordless sign-in');
  assert.equal(user.twoFactorChallengePurpose, 'email_login');
  assert.equal(user.twoFactorEmailCodePurpose, 'passwordless_login');
  assert.equal(user.twoFactorEmailCodeHash, hashEmailCode(sentMessage.code));
  assert.equal(challenge.jti, user.twoFactorChallengeId);
  assert.equal(challenge.purpose, 'passwordless_email_login');
});

test('email sign-in request does not send codes to staff accounts', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [emailService, 'sendTwoFactorCode', emailService.sendTwoFactorCode],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  let sent = false;
  User.findOne = () => ({ select: async () => ({ role: 'admin', isActive: true }) });
  emailService.sendTwoFactorCode = async () => { sent = true; };

  const res = response();
  await requestEmailLoginCode(
    { body: { email: 'admin@example.test' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /If an active student account exists/);
  assert.ok(res.body.challengeToken);
  assert.equal(sent, false);
});

test('email sign-in resend reuses the active challenge during the cooldown', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [emailService, 'sendTwoFactorCode', emailService.sendTwoFactorCode],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const user = {
    _id: '4123456789abcdef01234567',
    email: 'learner@example.test',
    role: 'student',
    isActive: true,
    twoFactorEmailLastSentAt: new Date(),
    twoFactorChallengeId: 'active-email-login-challenge',
    twoFactorChallengePurpose: 'email_login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
  };
  let sent = false;
  User.findOne = () => ({ select: async () => user });
  emailService.sendTwoFactorCode = async () => { sent = true; };

  const res = response();
  await requestEmailLoginCode(
    { body: { email: user.email } },
    res,
    (error) => { throw error; }
  );

  const challenge = jwt.verify(res.body.challengeToken, process.env.JWT_SECRET);
  assert.equal(challenge.jti, user.twoFactorChallengeId);
  assert.equal(sent, false);
  assert.equal(res.statusCode, 200);
});

test('valid student email code is consumed once before issuing a session', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [User, 'updateOne', User.updateOne],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const code = '024681';
  const user = {
    _id: '1123456789abcdef01234567',
    name: 'Student User',
    email: 'student@example.test',
    role: 'student',
    isActive: true,
    avatar: '',
    createdAt: new Date(),
    twoFactorMethods: [],
    twoFactorChallengeId: 'email-login-challenge',
    twoFactorChallengePurpose: 'email_login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailCodeHash: hashEmailCode(code),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'passwordless_login',
    twoFactorEmailCodeAttempts: 0,
  };
  let update;
  User.findOne = (filter) => ({
    select: async () => filter.twoFactorChallengeId === user.twoFactorChallengeId ? user : null,
  });
  User.updateOne = async (filter, changes) => {
    update = { filter, changes };
    Object.assign(user, changes.$set);
    return { matchedCount: 1 };
  };
  const challengeToken = jwt.sign(
    { purpose: 'passwordless_email_login', jti: user.twoFactorChallengeId },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );

  const res = response();
  await verifyEmailLoginCode(
    { body: { challengeToken, code } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token);
  assert.equal(res.body.user.email, user.email);
  assert.equal(update.filter.twoFactorEmailCodePurpose, 'passwordless_login');
  assert.equal(update.filter.twoFactorChallengePurpose, 'email_login');
  assert.equal(update.changes.$set.twoFactorChallengeId, '');
  assert.equal(update.changes.$set.twoFactorEmailCodeHash, '');

  const replayRes = response();
  await verifyEmailLoginCode(
    { body: { challengeToken, code } },
    replayRes,
    (error) => { throw error; }
  );
  assert.equal(replayRes.statusCode, 401);
  assert.equal(replayRes.body.token, undefined);
});

test('invalid email code is rejected and counted against its challenge', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [User, 'updateOne', User.updateOne],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const user = {
    _id: '2123456789abcdef01234567',
    role: 'student',
    isActive: true,
    twoFactorChallengeId: 'email-login-challenge',
    twoFactorChallengePurpose: 'email_login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailCodeHash: hashEmailCode('135790'),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'passwordless_login',
    twoFactorEmailCodeAttempts: 0,
  };
  let attemptedIncrement;
  User.findOne = () => ({ select: async () => user });
  User.updateOne = async (filter, changes) => {
    attemptedIncrement = changes.$inc?.twoFactorChallengeAttempts;
    return { matchedCount: 1 };
  };
  const challengeToken = jwt.sign(
    { purpose: 'passwordless_email_login', jti: user.twoFactorChallengeId },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );

  const res = response();
  await verifyEmailLoginCode(
    { body: { challengeToken, code: '000000' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'The email sign-in code is invalid or expired. Request a new code.');
  assert.equal(res.body.token, undefined);
  assert.equal(attemptedIncrement, 1);
});

test('passwordless student login still requires an enabled second factor', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [User, 'updateOne', User.updateOne],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const code = '987654';
  const user = {
    _id: '3123456789abcdef01234567',
    name: 'Student User',
    email: 'student@example.test',
    role: 'student',
    isActive: true,
    avatar: '',
    createdAt: new Date(),
    twoFactorMethods: ['totp'],
    twoFactorChallengeId: 'email-login-challenge',
    twoFactorChallengePurpose: 'email_login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailCodeHash: hashEmailCode(code),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'passwordless_login',
    twoFactorEmailCodeAttempts: 0,
    save: async () => {},
  };
  User.findOne = () => ({ select: async () => user });
  User.updateOne = async () => ({ matchedCount: 1 });
  const challengeToken = jwt.sign(
    { purpose: 'passwordless_email_login', jti: user.twoFactorChallengeId },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );

  const res = response();
  await verifyEmailLoginCode(
    { body: { challengeToken, code } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.requiresTwoFactor, true);
  assert.deepEqual(res.body.methods, ['totp']);
  assert.equal(res.body.token, undefined);
});

test('passwordless student email code satisfies an enabled email factor', async (t) => {
  const originals = [
    [User, 'findOne', User.findOne],
    [User, 'updateOne', User.updateOne],
  ];
  restore(t, originals);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-passwordless-email';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const code = '246810';
  const user = {
    _id: '5123456789abcdef01234567',
    name: 'Student User',
    email: 'student@example.test',
    role: 'student',
    isActive: true,
    avatar: '',
    createdAt: new Date(),
    twoFactorMethods: ['email'],
    twoFactorChallengeId: 'email-login-challenge',
    twoFactorChallengePurpose: 'email_login',
    twoFactorChallengeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorChallengeAttempts: 0,
    twoFactorEmailCodeHash: hashEmailCode(code),
    twoFactorEmailCodeExpiresAt: new Date(Date.now() + 60_000),
    twoFactorEmailCodePurpose: 'passwordless_login',
    twoFactorEmailCodeAttempts: 0,
  };
  User.findOne = () => ({ select: async () => user });
  User.updateOne = async () => ({ matchedCount: 1 });
  const challengeToken = jwt.sign(
    { purpose: 'passwordless_email_login', jti: user.twoFactorChallengeId },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );

  const res = response();
  await verifyEmailLoginCode(
    { body: { challengeToken, code } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token);
  assert.deepEqual(res.body.user.twoFactorMethods, ['email']);
  assert.equal(res.body.requiresTwoFactor, undefined);
});
