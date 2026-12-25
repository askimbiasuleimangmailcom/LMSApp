const test = require('node:test');
const assert = require('node:assert/strict');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const SchoolBrandingSettings = require('../models/SchoolBrandingSettings');
const { getSchoolBranding, updateSchoolBranding } = require('../controllers/schoolBrandingController');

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

test('school branding returns default terminology for older settings documents', async (t) => {
  const originalFindOne = SchoolBrandingSettings.findOne;
  SchoolBrandingSettings.findOne = () => ({ lean: async () => null });
  t.after(() => { SchoolBrandingSettings.findOne = originalFindOne; });

  const res = response();
  await getSchoolBranding({}, res, (error) => { throw error; });

  assert.equal(res.body.fieldLabels.organization, 'School');
  assert.equal(res.body.fieldLabels.className, 'Class name');
  assert.equal(res.body.fieldLabels.grade, 'Form');
  assert.equal(res.body.fieldLabels.termFee, 'Term fee (KES)');
});

test('school terminology accepts custom labels and keeps all other labels unchanged', async (t) => {
  const originals = {
    findOne: SchoolBrandingSettings.findOne,
    findOneAndUpdate: SchoolBrandingSettings.findOneAndUpdate,
    auditCreate: SchoolAuditLog.create,
  };
  let saved;
  SchoolBrandingSettings.findOne = () => ({ lean: async () => null });
  SchoolBrandingSettings.findOneAndUpdate = async (_filter, update) => {
    saved = update.$set;
    return {
      _id: '3123456789abcdef01234567',
      primaryColor: '#1d4ed8',
      backgroundColor: '',
      textColor: '',
      logoUrl: '',
      fieldLabels: new Map(Object.entries(update.$set.fieldLabels)),
    };
  };
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    SchoolBrandingSettings.findOne = originals.findOne;
    SchoolBrandingSettings.findOneAndUpdate = originals.findOneAndUpdate;
    SchoolAuditLog.create = originals.auditCreate;
  });

  const res = response();
  await updateSchoolBranding({
    user: { _id: '2123456789abcdef01234567', name: 'Admin', email: 'admin@example.test' },
    body: { fieldLabels: { className: 'Course name', grade: 'Programme' } },
  }, res, (error) => { throw error; });

  assert.equal(saved.fieldLabels.className, 'Course name');
  assert.equal(res.body.fieldLabels.className, 'Course name');
  assert.equal(res.body.fieldLabels.grade, 'Programme');
  assert.equal(res.body.fieldLabels.student, 'Student');
});

test('school terminology rejects unknown or blank field labels', async () => {
  for (const fieldLabels of [
    { unknownField: 'Custom label' },
    { className: '   ' },
    { grade: 'x'.repeat(81) },
  ]) {
    const res = response();
    await updateSchoolBranding({
      user: { _id: '2123456789abcdef01234567', name: 'Admin', email: 'admin@example.test' },
      body: { fieldLabels },
    }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 400);
  }
});
