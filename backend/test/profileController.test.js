const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const { register, updateProfile } = require('../controllers/authController');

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

test('student registration requires matching passwords and a phone number', async (t) => {
  const previousFindOne = User.findOne;
  const previousCreate = User.create;
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-for-registration';
  let createdUser;
  User.findOne = async () => null;
  User.create = async (input) => {
    createdUser = {
      ...input,
      _id: '0123456789abcdef01234567',
      createdAt: new Date(),
      twoFactorMethods: [],
    };
    return createdUser;
  };
  t.after(() => {
    User.findOne = previousFindOne;
    User.create = previousCreate;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const res = response();
  await register({
    body: {
      email: '  ada@example.test ',
      password: 'a-valid-password',
      confirmPassword: 'a-valid-password',
      profile: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        phoneNumber: '+254 700 123 456',
        studentId: 'ST-10',
        guardianEmail: '',
      },
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(createdUser.email, 'ada@example.test');
  assert.equal(createdUser.name, 'Ada Lovelace');
  assert.equal(createdUser.profile.phoneNumber, '+254 700 123 456');
  assert.equal(res.body.user.profile.studentId, 'ST-10');
  assert.ok(res.body.token);
});

test('registration rejects a missing phone number and a password mismatch', async (t) => {
  const previousFindOne = User.findOne;
  let lookupCount = 0;
  User.findOne = async () => {
    lookupCount += 1;
    return null;
  };
  t.after(() => { User.findOne = previousFindOne; });

  const baseBody = {
    email: 'learner@example.test',
    password: 'a-valid-password',
    confirmPassword: 'a-valid-password',
    profile: { firstName: 'Sam', lastName: 'Learner' },
  };
  const missingPhone = response();
  await register({ body: baseBody }, missingPhone, (error) => { throw error; });
  assert.equal(missingPhone.statusCode, 400);
  assert.match(missingPhone.body.message, /Phone number is required/);

  const mismatch = response();
  await register({
    body: { ...baseBody, confirmPassword: 'different-password', profile: { ...baseBody.profile, phoneNumber: '1234567890' } },
  }, mismatch, (error) => { throw error; });
  assert.equal(mismatch.statusCode, 400);
  assert.match(mismatch.body.message, /must match/);
  assert.equal(lookupCount, 0);
});

test('profile updates accept only the signed-in role’s profile fields', async (t) => {
  const previousFindById = User.findById;
  const profileValues = {
    firstName: 'Sam',
    middleName: '',
    lastName: 'Learner',
    phoneNumber: '',
  };
  const user = {
    _id: '0123456789abcdef01234567',
    name: 'Sam Learner',
    email: 'sam@example.test',
    role: 'instructor',
    avatar: '',
    isActive: true,
    twoFactorMethods: [],
    profile: { toObject: () => profileValues },
    save: async function save() {},
  };
  User.findById = async () => user;
  t.after(() => { User.findById = previousFindById; });

  const res = response();
  await updateProfile({
    user: { _id: user._id },
    body: {
      profile: {
        firstName: 'Samantha',
        lastName: 'Instructor',
        department: 'Engineering',
        specialization: 'Software',
        yearsOfExperience: '5',
      },
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(user.name, 'Samantha Instructor');
  assert.equal(user.profile.yearsOfExperience, 5);
  assert.equal(res.body.user.isActive, true);
  assert.equal(res.body.user.profile.specialization, 'Software');
  assert.equal(Object.hasOwn(res.body.user.profile, 'studentId'), false);
});
