const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ACCOUNT_EMAILS,
  seedScopeFor,
  validateSeedConfiguration,
} = require('../scripts/seedAccountWorkspaceData');

test('account workspace seed targets the requested existing accounts without changing credentials', () => {
  assert.deepEqual(ACCOUNT_EMAILS, {
    instructor: 'rehabsadik31@gmail.com',
    student: 'kumeabdu08@gmail.com',
    additional: 'kumeabdu080@gmail.com',
  });
  assert.equal(seedScopeFor(ACCOUNT_EMAILS.instructor), seedScopeFor(ACCOUNT_EMAILS.instructor));
  assert.notEqual(seedScopeFor(ACCOUNT_EMAILS.instructor), seedScopeFor(ACCOUNT_EMAILS.student));
});

test('account workspace seed requires explicit opt-in and a database URI', (t) => {
  const originalOptIn = process.env.SEED_ACCOUNT_WORKSPACE_DATA;
  const originalMongoUri = process.env.MONGO_URI;
  t.after(() => {
    if (originalOptIn === undefined) delete process.env.SEED_ACCOUNT_WORKSPACE_DATA;
    else process.env.SEED_ACCOUNT_WORKSPACE_DATA = originalOptIn;
    if (originalMongoUri === undefined) delete process.env.MONGO_URI;
    else process.env.MONGO_URI = originalMongoUri;
  });

  delete process.env.SEED_ACCOUNT_WORKSPACE_DATA;
  delete process.env.MONGO_URI;
  assert.throws(() => validateSeedConfiguration(), /SEED_ACCOUNT_WORKSPACE_DATA=true/);

  process.env.SEED_ACCOUNT_WORKSPACE_DATA = 'true';
  assert.throws(() => validateSeedConfiguration(), /MONGO_URI/);
  process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/test';
  assert.doesNotThrow(() => validateSeedConfiguration());
});
