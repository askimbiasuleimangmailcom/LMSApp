const test = require('node:test');
const assert = require('node:assert/strict');
const speakeasy = require('speakeasy');
const {
  decryptSecret,
  encryptSecret,
  hashEmailCode,
  verifyEmailCode,
  verifyTotp,
} = require('../services/twoFactorService');

test('authenticator secrets encrypt and invalid TOTP inputs are rejected', () => {
  const previousKey = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  process.env.TWO_FACTOR_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  try {
    const secret = speakeasy.generateSecret({ length: 20 }).base32;
    const encrypted = encryptSecret(secret);

    assert.notEqual(encrypted, secret);
    assert.equal(decryptSecret(encrypted), secret);
    const currentCode = speakeasy.totp({ secret, encoding: 'base32' });
    assert.ok(Number.isSafeInteger(verifyTotp(encrypted, currentCode)));
    assert.equal(verifyTotp(encrypted, undefined), null);
    assert.equal(verifyTotp(encrypted, 'not-a-code'), null);
  } finally {
    if (previousKey === undefined) delete process.env.TWO_FACTOR_ENCRYPTION_KEY;
    else process.env.TWO_FACTOR_ENCRYPTION_KEY = previousKey;
  }
});

test('email codes are verified with normalized input and a timing-safe hash comparison', (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-jwt-secret-for-email-codes';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const code = '004281';
  const hash = hashEmailCode(code);
  assert.equal(verifyEmailCode(hash, code), true);
  assert.equal(verifyEmailCode(hash, '004 281'), true);
  assert.equal(verifyEmailCode(hash, '004282'), false);
});
