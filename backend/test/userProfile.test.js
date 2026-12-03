const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeProfile,
  selectProfileForRole,
} = require('../utils/userProfile');

test('normalizes profile lists and rejects fields belonging to another role', () => {
  const profile = normalizeProfile({
    firstName: ' Ada ',
    lastName: 'Lovelace',
    subjects: 'Math, Computing\nLogic',
    yearsOfExperience: '12',
  }, 'instructor');

  assert.equal(profile.firstName, 'Ada');
  assert.deepEqual(profile.subjects, ['Math', 'Computing', 'Logic']);
  assert.equal(profile.yearsOfExperience, 12);
  assert.throws(
    () => normalizeProfile({ studentId: 'S-1' }, 'instructor'),
    /not available for this role/
  );
});

test('validates contact information and returns only current-role profile fields', () => {
  assert.throws(
    () => normalizeProfile({ phoneNumber: 'abc' }, 'student'),
    /valid phone number/
  );
  assert.throws(
    () => normalizeProfile({ guardianEmail: 'not-an-email' }, 'student'),
    /valid email address/
  );

  const profile = selectProfileForRole({
    firstName: 'Grace',
    lastName: 'Hopper',
    studentId: 'ST-10',
    recoveryEmail: 'private@example.test',
  }, 'student');
  assert.equal(profile.firstName, 'Grace');
  assert.equal(profile.studentId, 'ST-10');
  assert.equal(Object.hasOwn(profile, 'recoveryEmail'), false);
});
