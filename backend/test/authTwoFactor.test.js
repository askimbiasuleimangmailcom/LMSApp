const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const { googleLogin, login } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');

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

test('non-student login requires enrollment while a student without 2FA can sign in', async (t) => {
  const originalFindOne = User.findOne;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-auth-flow';
  const makeUser = (role) => ({
    _id: role === 'admin' ? '0123456789abcdef01234567' : '1123456789abcdef01234567',
    name: 'Test User',
    email: `${role}@example.test`,
    role,
    isActive: true,
    twoFactorMethods: [],
    comparePassword: async () => true,
    save: async () => {},
  });
  let user = makeUser('admin');
  User.findOne = () => ({ select: async () => user });
  t.after(() => {
    User.findOne = originalFindOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const adminRes = response();
  await login({ body: { email: user.email, password: 'valid-password', role: 'admin' } }, adminRes, (error) => { throw error; });
  assert.equal(adminRes.statusCode, 200);
  assert.equal(adminRes.body.requiresTwoFactorSetup, true);
  assert.ok(adminRes.body.challengeToken);
  assert.equal(adminRes.body.token, undefined);

  user = makeUser('instructor');
  const instructorRes = response();
  await login(
    { body: { email: user.email, password: 'valid-password', role: 'instructor' } },
    instructorRes,
    (error) => { throw error; }
  );
  assert.equal(instructorRes.statusCode, 200);
  assert.equal(instructorRes.body.requiresTwoFactorSetup, true);
  assert.ok(instructorRes.body.challengeToken);
  assert.equal(instructorRes.body.token, undefined);

  user = makeUser('student');
  user.twoFactorSetupRequired = true;
  const studentRes = response();
  await login({ body: { email: user.email, password: 'valid-password', role: 'student' } }, studentRes, (error) => { throw error; });
  assert.equal(studentRes.statusCode, 200);
  assert.ok(studentRes.body.token);
  assert.equal(studentRes.body.requiresTwoFactor, undefined);
});

test('administrator with an enabled factor is prompted to verify it despite a stale setup flag', async (t) => {
  const originalFindOne = User.findOne;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-auth-flow';
  const user = {
    _id: '0123456789abcdef01234567',
    name: 'Test Admin',
    email: 'admin@example.test',
    role: 'superadmin',
    isActive: true,
    twoFactorMethods: ['totp'],
    twoFactorSetupRequired: true,
    comparePassword: async () => true,
    save: async () => {},
  };
  User.findOne = () => ({ select: async () => user });
  t.after(() => {
    User.findOne = originalFindOne;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const res = response();
  await login(
    { body: { email: user.email, password: 'valid-password', role: 'superadmin' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.requiresTwoFactor, true);
  assert.deepEqual(res.body.methods, ['totp']);
  assert.equal(res.body.requiresTwoFactorSetup, false);
  assert.ok(res.body.challengeToken);
});

test('normal protected routes reject purpose-scoped challenge tokens', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-auth-flow';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const token = jwt.sign(
    { id: '0123456789abcdef01234567', purpose: 'two_factor_login', jti: 'challenge-id' },
    process.env.JWT_SECRET,
    { expiresIn: '5m' }
  );
  const res = response();
  let nextCalled = false;
  await protect({ headers: { authorization: `Bearer ${token}` } }, res, () => { nextCalled = true; });

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('Google login creates a student only from a verified ID token', async (t) => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;
  const previousGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  const previousSecret = process.env.JWT_SECRET;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
  process.env.JWT_SECRET = 'test-jwt-secret-for-auth-flow';
  let createdUser;
  let verificationAudience;
  const user = {
    _id: '2123456789abcdef01234567',
    name: 'Google Student',
    email: 'google@example.test',
    role: 'student',
    isActive: true,
    twoFactorMethods: [],
    profile: {},
  };
  User.findOne = () => ({ select: async () => null });
  User.create = async (data) => {
    createdUser = data;
    return user;
  };
  OAuth2Client.prototype.verifyIdToken = async ({ audience }) => {
    verificationAudience = audience;
    return {
      getPayload: () => ({
        email: 'Google@Example.Test',
        email_verified: true,
        name: 'Google Student',
      }),
    };
  };
  t.after(() => {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
    if (previousGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousGoogleClientId;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const res = response();
  await googleLogin(
    { body: { credential: 'verified-google-token', role: 'student' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(verificationAudience, 'test-google-client-id');
  assert.equal(createdUser.email, 'google@example.test');
  assert.equal(createdUser.role, 'student');
  assert.equal(createdUser.profile.firstName, 'Google');
  assert.equal(createdUser.profile.lastName, 'Student');
  assert.equal(typeof createdUser.password, 'string');
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token);
});

test('Google login still requires two-factor setup for administrators', async (t) => {
  const originalFindOne = User.findOne;
  const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;
  const previousGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  const previousSecret = process.env.JWT_SECRET;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
  process.env.JWT_SECRET = 'test-jwt-secret-for-auth-flow';
  const user = {
    _id: '3123456789abcdef01234567',
    name: 'Admin User',
    email: 'admin@example.test',
    role: 'admin',
    isActive: true,
    twoFactorMethods: [],
    profile: {},
    save: async () => {},
  };
  User.findOne = () => ({ select: async () => user });
  OAuth2Client.prototype.verifyIdToken = async () => ({
    getPayload: () => ({
      email: user.email,
      email_verified: true,
      name: user.name,
    }),
  });
  t.after(() => {
    User.findOne = originalFindOne;
    OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
    if (previousGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousGoogleClientId;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const res = response();
  await googleLogin(
    { body: { credential: 'verified-admin-token', role: 'admin' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.requiresTwoFactorSetup, true);
  assert.ok(res.body.challengeToken);
  assert.equal(res.body.token, undefined);
});

test('Google login rejects unverified email addresses', async (t) => {
  const originalFindOne = User.findOne;
  const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;
  const previousGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
  User.findOne = () => {
    throw new Error('Unverified Google accounts must not be looked up');
  };
  OAuth2Client.prototype.verifyIdToken = async () => ({
    getPayload: () => ({
      email: 'unverified@example.test',
      email_verified: false,
      name: 'Unverified User',
    }),
  });
  t.after(() => {
    User.findOne = originalFindOne;
    OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
    if (previousGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousGoogleClientId;
  });

  const res = response();
  await googleLogin(
    { body: { credential: 'unverified-google-token' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /could not be verified/i);
});

test('Google login rejects credentials that fail token verification', async (t) => {
  const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;
  const previousGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
  OAuth2Client.prototype.verifyIdToken = async () => {
    throw new Error('Invalid token signature');
  };
  t.after(() => {
    OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
    if (previousGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousGoogleClientId;
  });

  const res = response();
  await googleLogin(
    { body: { credential: 'invalid-google-token' } },
    res,
    (error) => { throw error; }
  );

  assert.equal(res.statusCode, 401);
  assert.match(res.body.message, /could not be verified/i);
});
