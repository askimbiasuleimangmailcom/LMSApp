const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const speakeasy = require('speakeasy');

const getEncryptionKey = () => {
  const key = Buffer.from(process.env.TWO_FACTOR_ENCRYPTION_KEY || '', 'base64');
  if (key.length !== 32) {
    throw new Error('TWO_FACTOR_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }
  return key;
};

const encryptSecret = (secret) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
};

const decryptSecret = (encryptedSecret) => {
  const [version, encodedIv, encodedTag, encodedCiphertext] = (encryptedSecret || '').split('.');
  if (version !== 'v1' || !encodedIv || !encodedTag || !encodedCiphertext) {
    throw new Error('Stored authenticator secret is invalid');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(encodedIv, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
};

const createTotpSetup = async (email) => {
  const secret = speakeasy.generateSecret({ length: 20 });
  const label = `LMSApp:${email}`;
  const otpauthUrl = speakeasy.otpauthURL({
    secret: secret.base32,
    label,
    issuer: 'LMSApp',
    encoding: 'base32',
    algorithm: 'sha1',
    digits: 6,
    period: 30,
  });
  return {
    encryptedSecret: encryptSecret(secret.base32),
    qrCodeDataUrl: await QRCode.toDataURL(otpauthUrl),
  };
};

const verifyTotp = (encryptedSecret, token) => {
  if (typeof token !== 'string' || !encryptedSecret) return null;
  const result = speakeasy.totp.verifyDelta({
    secret: decryptSecret(encryptedSecret),
    encoding: 'base32',
    token: token.replace(/\s/g, ''),
    window: 1,
  });
  return result === undefined ? null : Math.floor(Date.now() / 30000) + result.delta;
};

const createEmailCode = () => crypto.randomInt(0, 1000000).toString().padStart(6, '0');

const hashEmailCode = (code) => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(code).digest('hex');
};

const verifyEmailCode = (expectedHash, candidate) => {
  if (typeof candidate !== 'string' || !expectedHash) return false;
  const normalized = candidate.replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = Buffer.from(hashEmailCode(normalized), 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
};

const createChallengeToken = (userId, purpose) => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
  if (!['login', 'setup'].includes(purpose)) throw new Error('Invalid two-factor challenge purpose');
  const challengeId = crypto.randomBytes(24).toString('base64url');
  return {
    challengeId,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    token: jwt.sign(
      { id: userId, purpose: `two_factor_${purpose}`, jti: challengeId },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    ),
  };
};

const createEmailLoginChallengeToken = (challengeId = crypto.randomBytes(24).toString('base64url')) => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
  return {
    challengeId,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    token: jwt.sign(
      { purpose: 'passwordless_email_login', jti: challengeId },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    ),
  };
};

module.exports = {
  createChallengeToken,
  createEmailLoginChallengeToken,
  createEmailCode,
  createTotpSetup,
  decryptSecret,
  encryptSecret,
  hashEmailCode,
  verifyEmailCode,
  verifyTotp,
};
