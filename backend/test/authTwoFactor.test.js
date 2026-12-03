const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { login } = require('../controllers/authController');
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

test('administrator login requires enrollment while a student without 2FA can sign in', async (t) => {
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

  user = makeUser('student');
  const studentRes = response();
  await login({ body: { email: user.email, password: 'valid-password', role: 'student' } }, studentRes, (error) => { throw error; });
  assert.equal(studentRes.statusCode, 200);
  assert.ok(studentRes.body.token);
  assert.equal(studentRes.body.requiresTwoFactor, undefined);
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
  assert.match(res.body.message, /Complete two-factor verification/);
});
