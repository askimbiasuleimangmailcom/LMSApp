const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User');
const { resetSuperAdminTwoFactor } = require('../scripts/resetSuperAdminTwoFactor');

const envKeys = ['MONGO_URI', 'SUPER_ADMIN_CURRENT_EMAIL', 'RESET_SUPER_ADMIN_2FA'];

test('out-of-band recovery resets only the selected active Super Admin factors', async (t) => {
  const originalConnect = mongoose.connect;
  const originalFindOne = User.findOne;
  const originalLog = console.log;
  const oldEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  const user = {
    email: 'owner@example.test',
    isActive: true,
    twoFactorMethods: ['totp', 'email'],
    twoFactorSetupRequired: false,
    twoFactorTotpSecret: 'encrypted-secret',
    twoFactorPendingTotpSecret: 'encrypted-pending-secret',
    twoFactorLastTotpStep: 20,
    twoFactorEmailCodeHash: 'code-hash',
    twoFactorEmailCodeExpiresAt: new Date(),
    twoFactorEmailCodePurpose: 'login',
    twoFactorEmailCodeAttempts: 2,
    twoFactorEmailLastSentAt: new Date(),
    twoFactorChallengeId: 'challenge-id',
    twoFactorChallengeAttempts: 3,
    twoFactorChallengePurpose: 'login',
    twoFactorChallengeExpiresAt: new Date(),
    save: async () => {},
  };
  let connectedUri;
  mongoose.connect = async (uri) => { connectedUri = uri; };
  User.findOne = (filter) => {
    assert.deepEqual(filter, { role: 'superadmin', email: 'owner@example.test' });
    return { select: async () => user };
  };
  console.log = () => {};
  process.env.MONGO_URI = 'mongodb://recovery-test';
  process.env.SUPER_ADMIN_CURRENT_EMAIL = ' Owner@Example.Test ';
  process.env.RESET_SUPER_ADMIN_2FA = 'YES';
  t.after(() => {
    mongoose.connect = originalConnect;
    User.findOne = originalFindOne;
    console.log = originalLog;
    for (const key of envKeys) {
      if (oldEnv[key] === undefined) delete process.env[key];
      else process.env[key] = oldEnv[key];
    }
  });

  await resetSuperAdminTwoFactor();

  assert.equal(connectedUri, 'mongodb://recovery-test');
  assert.deepEqual(user.twoFactorMethods, []);
  assert.equal(user.twoFactorSetupRequired, true);
  assert.equal(user.twoFactorTotpSecret, '');
  assert.equal(user.twoFactorPendingTotpSecret, '');
  assert.equal(user.twoFactorLastTotpStep, 0);
  assert.equal(user.twoFactorEmailCodeHash, '');
  assert.equal(user.twoFactorEmailCodeExpiresAt, null);
  assert.equal(user.twoFactorEmailLastSentAt, null);
  assert.equal(user.twoFactorChallengeId, '');
  assert.equal(user.twoFactorChallengePurpose, null);
});

test('out-of-band recovery requires an explicit confirmation flag', async (t) => {
  const oldEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  process.env.MONGO_URI = 'mongodb://recovery-test';
  process.env.SUPER_ADMIN_CURRENT_EMAIL = 'owner@example.test';
  delete process.env.RESET_SUPER_ADMIN_2FA;
  t.after(() => {
    for (const key of envKeys) {
      if (oldEnv[key] === undefined) delete process.env[key];
      else process.env[key] = oldEnv[key];
    }
  });

  await assert.rejects(
    resetSuperAdminTwoFactor(),
    /RESET_SUPER_ADMIN_2FA=YES/
  );
});

test('out-of-band recovery refuses a local database URI', async (t) => {
  const oldEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/lms';
  process.env.SUPER_ADMIN_CURRENT_EMAIL = 'owner@example.test';
  process.env.RESET_SUPER_ADMIN_2FA = 'YES';
  t.after(() => {
    for (const key of envKeys) {
      if (oldEnv[key] === undefined) delete process.env[key];
      else process.env[key] = oldEnv[key];
    }
  });

  await assert.rejects(
    resetSuperAdminTwoFactor(),
    /Refusing to reset a local MongoDB instance/
  );
});

test('out-of-band recovery refuses inactive Super Admin accounts', async (t) => {
  const originalConnect = mongoose.connect;
  const originalFindOne = User.findOne;
  const oldEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  mongoose.connect = async () => {};
  User.findOne = () => ({
    select: async () => ({ isActive: false }),
  });
  process.env.MONGO_URI = 'mongodb://recovery-test';
  process.env.SUPER_ADMIN_CURRENT_EMAIL = 'owner@example.test';
  process.env.RESET_SUPER_ADMIN_2FA = 'YES';
  t.after(() => {
    mongoose.connect = originalConnect;
    User.findOne = originalFindOne;
    for (const key of envKeys) {
      if (oldEnv[key] === undefined) delete process.env[key];
      else process.env[key] = oldEnv[key];
    }
  });

  await assert.rejects(
    resetSuperAdminTwoFactor(),
    /account is inactive/
  );
});
