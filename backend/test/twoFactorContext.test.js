const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const loadTwoFactorContext = require('../middleware/twoFactorContext');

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

test('reports an expired two-factor JWT separately', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-expiry';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const expiredToken = jwt.sign(
    { id: '0123456789abcdef01234567', purpose: 'two_factor_login' },
    process.env.JWT_SECRET,
    { expiresIn: '-1s' }
  );
  const res = response();
  await loadTwoFactorContext({
    body: { challengeToken: expiredToken },
    headers: {},
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'This two-factor challenge expired. Start a new sign-in.');
});

test('reports a JWT signed with a different secret as an invalid challenge', async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-current-service';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const invalidToken = jwt.sign(
    { id: '0123456789abcdef01234567', purpose: 'two_factor_login' },
    'test-jwt-secret-for-another-service'
  );
  const res = response();
  await loadTwoFactorContext({
    body: { challengeToken: invalidToken },
    headers: {},
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'This two-factor challenge token is invalid. Start a new sign-in.');
});
