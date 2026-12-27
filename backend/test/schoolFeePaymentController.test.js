const test = require('node:test');
const assert = require('node:assert/strict');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolStudent = require('../models/SchoolStudent');
const mpesa = require('../services/mpesaService');
const { startSchoolFeePayment } = require('../controllers/paymentController');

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

const linkedStudent = {
  _id: '2123456789abcdef01234567',
  class: { name: 'Form 3', termFeeKes: 15000 },
};

const prepareMocks = (t, { paidKes = 5000 } = {}) => {
  const originals = {
    studentFindOne: SchoolStudent.findOne,
    paymentUpdateMany: SchoolFeePayment.updateMany,
    paymentFindOne: SchoolFeePayment.findOne,
    paymentAggregate: SchoolFeePayment.aggregate,
    paymentCreate: SchoolFeePayment.create,
    assertCredentials: mpesa.assertCredentials,
    normalizePhoneNumber: mpesa.normalizePhoneNumber,
  };
  let createdPayment;
  SchoolStudent.findOne = () => ({ populate: async () => linkedStudent });
  SchoolFeePayment.updateMany = async () => ({ modifiedCount: 0 });
  SchoolFeePayment.findOne = () => ({ sort: async () => null });
  SchoolFeePayment.aggregate = async () => [{ paidKes }];
  SchoolFeePayment.create = async (input) => {
    createdPayment = {
      ...input,
      _id: '3123456789abcdef01234567',
      save: async () => {},
    };
    return createdPayment;
  };
  mpesa.assertCredentials = () => {};
  mpesa.normalizePhoneNumber = () => '254712345678';
  t.after(() => {
    SchoolStudent.findOne = originals.studentFindOne;
    SchoolFeePayment.updateMany = originals.paymentUpdateMany;
    SchoolFeePayment.findOne = originals.paymentFindOne;
    SchoolFeePayment.aggregate = originals.paymentAggregate;
    SchoolFeePayment.create = originals.paymentCreate;
    mpesa.assertCredentials = originals.assertCredentials;
    mpesa.normalizePhoneNumber = originals.normalizePhoneNumber;
  });
  return { get createdPayment() { return createdPayment; } };
};

test('school fee payment rejects amounts above the outstanding balance', async (t) => {
  const mocks = prepareMocks(t);
  const res = response();
  await startSchoolFeePayment({
    user: { _id: '1123456789abcdef01234567', role: 'student', profile: {} },
    body: { amountKes: 10001, method: 'paybill' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /outstanding balance of KES 10,000/);
  assert.equal(mocks.createdPayment, undefined);
});

test('school fee payment creates a pending Paybill request for a partial amount', async (t) => {
  const mocks = prepareMocks(t);
  const res = response();
  await startSchoolFeePayment({
    user: { _id: '1123456789abcdef01234567', role: 'student', profile: {} },
    body: { amountKes: 3500, method: 'paybill' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.payment.amountKes, 3500);
  assert.equal(res.body.payment.status, 'pending');
  assert.match(res.body.payment.reference, /^LMSFEE[A-F0-9]{6}$/);
  assert.equal(mocks.createdPayment.term, 'School fees');
  assert.equal(mocks.createdPayment.status, 'pending');
});
