const test = require('node:test');
const assert = require('node:assert/strict');
const { validateDemoConfiguration } = require('../scripts/seedDemoAccounts');

const demoEnvironmentKeys = [
  'SEED_DEMO_ACCOUNTS',
  'DEMO_STUDENT_PASSWORD',
  'DEMO_INSTRUCTOR_PASSWORD',
  'DEMO_SUBADMIN_PASSWORD',
  'DEMO_SUPERADMIN_PASSWORD',
];

test('demo account seeding requires explicit opt-in and four strong passwords', (t) => {
  const originalValues = Object.fromEntries(demoEnvironmentKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const key of demoEnvironmentKeys) {
      if (originalValues[key] === undefined) delete process.env[key];
      else process.env[key] = originalValues[key];
    }
  });

  for (const key of demoEnvironmentKeys) delete process.env[key];
  assert.throws(() => validateDemoConfiguration(), /SEED_DEMO_ACCOUNTS=true/);

  process.env.SEED_DEMO_ACCOUNTS = 'true';
  assert.throws(() => validateDemoConfiguration(), /DEMO_STUDENT_PASSWORD/);
  for (const key of demoEnvironmentKeys.slice(1)) process.env[key] = 'long-demo-password';
  assert.doesNotThrow(() => validateDemoConfiguration());
});
