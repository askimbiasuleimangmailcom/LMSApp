const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const { normalizeColor, updateAccountBranding } = require('../controllers/brandingController');

test('brand colors are normalized only when they are six-digit hex values', () => {
  assert.equal(normalizeColor('#A1B2C3'), '#a1b2c3');
  assert.equal(normalizeColor('#fff'), null);
  assert.equal(normalizeColor('blue'), null);
  assert.equal(normalizeColor(''), null);
});

test('Super Admin can save and clear a single account color override', async (t) => {
  const originalFindById = User.findById;
  const account = {
    _id: '1234567890abcdef12345678',
    name: 'Student',
    email: 'student@example.com',
    role: 'student',
    brandColor: '',
    save: async () => {},
  };
  User.findById = async () => account;
  t.after(() => { User.findById = originalFindById; });

  const invoke = async (brandColor) => {
    const response = {
      statusCode: 200,
      body: null,
      status(statusCode) { this.statusCode = statusCode; return this; },
      json(body) { this.body = body; return this; },
    };
    await updateAccountBranding(
      { params: { userId: account._id }, body: { brandColor } },
      response,
      (error) => { throw error; }
    );
    return response;
  };

  const saved = await invoke('#A1B2C3');
  assert.equal(saved.body.brandColor, '#a1b2c3');
  assert.equal(account.brandColor, '#a1b2c3');

  const cleared = await invoke(null);
  assert.equal(cleared.body.brandColor, '');
  assert.equal(account.brandColor, '');
});
