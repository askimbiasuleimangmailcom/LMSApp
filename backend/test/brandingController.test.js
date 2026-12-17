const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const BrandingSettings = require('../models/BrandingSettings');
const {
  normalizeColor,
  updateAccountBranding,
  updateGlobalColor,
} = require('../controllers/brandingController');

test('brand colors are normalized only when they are six-digit hex values', () => {
  assert.equal(normalizeColor('#A1B2C3'), '#a1b2c3');
  assert.equal(normalizeColor('#fff'), null);
  assert.equal(normalizeColor('blue'), null);
  assert.equal(normalizeColor(''), null);
});

test('Super Admin can save and clear account appearance overrides', async (t) => {
  const originalFindById = User.findById;
  const account = {
    _id: '1234567890abcdef12345678',
    name: 'Student',
    email: 'student@example.com',
    role: 'student',
    brandColor: '',
    brandBackgroundColor: '',
    brandTextColor: '',
    save: async () => {},
  };
  User.findById = async () => account;
  t.after(() => { User.findById = originalFindById; });

  const invoke = async (body) => {
    const response = {
      statusCode: 200,
      body: null,
      status(statusCode) { this.statusCode = statusCode; return this; },
      json(body) { this.body = body; return this; },
    };
    await updateAccountBranding(
      { params: { userId: account._id }, body },
      response,
      (error) => { throw error; }
    );
    return response;
  };

  const saved = await invoke({
    brandColor: '#A1B2C3',
    backgroundColor: '#F0F1F2',
    textColor: '#172033',
  });
  assert.equal(saved.body.brandColor, '#a1b2c3');
  assert.equal(account.brandColor, '#a1b2c3');
  assert.equal(saved.body.backgroundColor, '#f0f1f2');
  assert.equal(account.brandBackgroundColor, '#f0f1f2');
  assert.equal(saved.body.textColor, '#172033');
  assert.equal(account.brandTextColor, '#172033');

  const cleared = await invoke({
    brandColor: null,
    backgroundColor: null,
    textColor: null,
  });
  assert.equal(cleared.body.brandColor, '');
  assert.equal(account.brandColor, '');
  assert.equal(cleared.body.backgroundColor, '');
  assert.equal(account.brandBackgroundColor, '');
  assert.equal(cleared.body.textColor, '');
  assert.equal(account.brandTextColor, '');
});

test('Super Admin can save and clear global background and text colors', async (t) => {
  const originalFindOneAndUpdate = BrandingSettings.findOneAndUpdate;
  const settings = { primaryColor: '#3558c9', backgroundColor: '', textColor: '', logoUrl: '' };
  BrandingSettings.findOneAndUpdate = async (_filter, update) => {
    Object.assign(settings, update.$set);
    return settings;
  };
  t.after(() => { BrandingSettings.findOneAndUpdate = originalFindOneAndUpdate; });

  const invoke = async (body) => {
    const response = {
      statusCode: 200,
      body: null,
      status(statusCode) { this.statusCode = statusCode; return this; },
      json(body) { this.body = body; return this; },
    };
    await updateGlobalColor({ body }, response, (error) => { throw error; });
    return response;
  };

  const saved = await invoke({ backgroundColor: '#F0F1F2', textColor: '#172033' });
  assert.equal(saved.body.backgroundColor, '#f0f1f2');
  assert.equal(saved.body.textColor, '#172033');

  const cleared = await invoke({ backgroundColor: null, textColor: '' });
  assert.equal(cleared.body.backgroundColor, '');
  assert.equal(cleared.body.textColor, '');
});
