const test = require('node:test');
const assert = require('node:assert/strict');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const SchoolClass = require('../models/SchoolClass');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');
const User = require('../models/User');
const schoolRoutes = require('../routes/schoolRoutes');
const { createAttendance, createStudent, deleteClass } = require('../controllers/schoolController');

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

test('new school records are real records unless explicitly seeded as demo data', () => {
  const records = [
    new SchoolClass({ name: 'Grade 4' }),
    new SchoolStudent({ admissionNumber: 'SMS-2026-001', firstName: 'Real', lastName: 'Student', gender: 'Female' }),
    new SchoolAttendance({ status: 'Present' }),
    new SchoolFeePayment({ amountKes: 1000, term: 'Term 1' }),
    new SchoolResult({ exam: 'Term 1', subject: 'Mathematics', marks: 80 }),
  ];

  assert.deepEqual(records.map(({ isDemo }) => isDemo), [false, false, false, false, false]);
});

test('attendance dates are stored as Nairobi calendar-day UTC dates', async (t) => {
  const originalFindById = SchoolStudent.findById;
  const originalFindOneAndUpdate = SchoolAttendance.findOneAndUpdate;
  const originalAuditCreate = SchoolAuditLog.create;
  const studentId = '0123456789abcdef01234567';
  const classId = '1123456789abcdef01234567';
  const attendance = { _id: 'attendance-id', status: 'Present' };
  let update;

  SchoolStudent.findById = () => ({
    select: () => ({ lean: async () => ({ _id: studentId, class: classId, isActive: true }) }),
  });
  SchoolAttendance.findOneAndUpdate = (filter, fields) => {
    update = { filter, fields };
    return { populate: async () => attendance };
  };
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    SchoolStudent.findById = originalFindById;
    SchoolAttendance.findOneAndUpdate = originalFindOneAndUpdate;
    SchoolAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await createAttendance({
    user: { role: 'admin', _id: '2123456789abcdef01234567', name: 'School Admin', email: 'admin@example.test' },
    body: { student: studentId, class: classId, date: '2026-03-10', status: 'Present' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(update.filter.date.toISOString(), '2026-03-10T00:00:00.000Z');
  assert.equal(update.fields.date.toISOString(), '2026-03-10T00:00:00.000Z');
  assert.equal(res.body.attendance, attendance);
});

test('attendance rejects invalid calendar dates before touching records', async () => {
  const res = response();
  let receivedError;
  await createAttendance({
    user: { role: 'admin', _id: '2123456789abcdef01234567' },
    body: { student: '0123456789abcdef01234567', class: '1123456789abcdef01234567', date: '2026-02-31', status: 'Present' },
  }, res, (error) => { receivedError = error; });

  assert.equal(receivedError.statusCode, 400);
  assert.match(receivedError.message, /valid attendance date/i);
});

test('attendance register filters by date without widening a teacher class scope', async (t) => {
  const originalClassFind = SchoolClass.find;
  const originalAttendanceFind = SchoolAttendance.find;
  const assignedClassId = '1123456789abcdef01234567';
  const requestedClassId = '2123456789abcdef01234567';
  const teacherId = '3123456789abcdef01234567';
  let attendanceFilter;

  SchoolClass.find = (filter) => {
    assert.deepEqual(filter, { teacher: teacherId });
    return { select: () => ({ lean: async () => [{ _id: assignedClassId }] }) };
  };
  SchoolAttendance.find = (filter) => {
    attendanceFilter = filter;
    const query = {
      populate() { return this; },
      sort() { return this; },
      limit() { return this; },
      lean: async () => [],
    };
    return query;
  };
  t.after(() => {
    SchoolClass.find = originalClassFind;
    SchoolAttendance.find = originalAttendanceFind;
  });

  const route = schoolRoutes.stack.find(({ route: item }) => item?.path === '/attendance' && item.methods.get);
  const handler = route.route.stack[0].handle;
  await handler({
    user: { role: 'instructor', _id: teacherId },
    query: { class: requestedClassId, date: '2026-03-10' },
  }, response(), (error) => { throw error; });

  assert.deepEqual(attendanceFilter.$and[0], { class: { $in: [assignedClassId] } });
  assert.deepEqual(attendanceFilter.$and[1], { class: requestedClassId });
  assert.deepEqual(attendanceFilter.$and[2], {
    date: { $gte: new Date('2026-03-10T00:00:00.000Z'), $lt: new Date('2026-03-11T00:00:00.000Z') },
  });
});

test('school enrollment can link only an existing LMS student account', async (t) => {
  const originalExists = User.exists;
  User.exists = async () => false;
  t.after(() => { User.exists = originalExists; });

  const res = response();
  let receivedError;
  await createStudent({
    user: { role: 'admin', _id: '2123456789abcdef01234567' },
    body: { user: '3123456789abcdef01234567', firstName: 'Sample', lastName: 'Learner' },
  }, res, (error) => { receivedError = error; });

  assert.equal(receivedError.statusCode, 400);
  assert.match(receivedError.message, /existing student account/i);
});

test('class deletion is blocked while timetable entries reference it', async (t) => {
  const originalStudentExists = SchoolStudent.exists;
  const originalTimetableExists = SchoolTimetableEntry.exists;
  const originalClassDelete = SchoolClass.findByIdAndDelete;
  let classDeleted = false;

  SchoolStudent.exists = async () => null;
  SchoolTimetableEntry.exists = async () => ({ _id: 'timetable-entry' });
  SchoolClass.findByIdAndDelete = async () => {
    classDeleted = true;
    return null;
  };
  t.after(() => {
    SchoolStudent.exists = originalStudentExists;
    SchoolTimetableEntry.exists = originalTimetableExists;
    SchoolClass.findByIdAndDelete = originalClassDelete;
  });

  let receivedError;
  await deleteClass({
    user: { role: 'admin', _id: '2123456789abcdef01234567' },
    params: { id: '1123456789abcdef01234567' },
  }, response(), (error) => { receivedError = error; });

  assert.equal(receivedError.statusCode, 409);
  assert.match(receivedError.message, /timetable entries/i);
  assert.equal(classDeleted, false);
});
