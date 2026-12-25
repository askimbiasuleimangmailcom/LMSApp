const test = require('node:test');
const assert = require('node:assert/strict');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const StudentPersonalTimetableEntry = require('../models/StudentPersonalTimetableEntry');
const schoolRoutes = require('../routes/schoolRoutes');
const {
  createPersonalTimetableEntry,
  listPersonalTimetable,
  updatePersonalTimetableEntry,
} = require('../controllers/studentPersonalTimetableController');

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

test('students can list only their own personal timetable entries', async (t) => {
  const originalFind = StudentPersonalTimetableEntry.find;
  const studentId = '2123456789abcdef01234567';
  let filter;

  StudentPersonalTimetableEntry.find = (queryFilter) => {
    filter = queryFilter;
    return {
      sort() {
        return this;
      },
      lean: async () => [{
        _id: '3123456789abcdef01234567',
        student: studentId,
        dayOfWeek: 1,
        startTime: '16:00',
        endTime: '17:00',
        subject: 'Mathematics revision',
        location: 'Library',
      }],
    };
  };
  t.after(() => { StudentPersonalTimetableEntry.find = originalFind; });

  const res = response();
  await listPersonalTimetable({ user: { _id: studentId } }, res, (error) => { throw error; });

  assert.deepEqual(filter, { student: studentId });
  assert.equal(res.body.entries.length, 1);
  assert.equal(res.body.entries[0].subject, 'Mathematics revision');
  assert.equal(Object.hasOwn(res.body.entries[0], 'student'), false);
});

test('personal timetable creation validates periods, prevents overlap, and attributes the entry to its owner', async (t) => {
  const originalExists = StudentPersonalTimetableEntry.exists;
  const originalCreate = StudentPersonalTimetableEntry.create;
  const originalAuditCreate = SchoolAuditLog.create;
  const studentId = '2123456789abcdef01234567';
  const entryId = '3123456789abcdef01234567';
  let conflictFilter;
  let created;
  StudentPersonalTimetableEntry.exists = async (filter) => {
    conflictFilter = filter;
    return null;
  };
  StudentPersonalTimetableEntry.create = async (fields) => {
    created = fields;
    return { _id: entryId, ...fields };
  };
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    StudentPersonalTimetableEntry.exists = originalExists;
    StudentPersonalTimetableEntry.create = originalCreate;
    SchoolAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await createPersonalTimetableEntry({
    user: { _id: studentId, name: 'Student', email: 'student@example.test' },
    body: {
      dayOfWeek: '1',
      startTime: '16:00',
      endTime: '17:00',
      subject: '  Mathematics revision  ',
      location: 'Library',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(created.student, studentId);
  assert.equal(created.subject, 'Mathematics revision');
  assert.deepEqual(conflictFilter, {
    student: studentId,
    dayOfWeek: 1,
    startTime: { $lt: '17:00' },
    endTime: { $gt: '16:00' },
  });
  assert.equal(res.body.entry.subject, 'Mathematics revision');
  assert.equal(Object.hasOwn(res.body.entry, 'student'), false);
});

test('personal timetable update is scoped to the signed-in student and checks overlaps', async (t) => {
  const originalFindOne = StudentPersonalTimetableEntry.findOne;
  const originalExists = StudentPersonalTimetableEntry.exists;
  const originalAuditCreate = SchoolAuditLog.create;
  const studentId = '2123456789abcdef01234567';
  const entryId = '3123456789abcdef01234567';
  const entry = {
    _id: entryId,
    dayOfWeek: 1,
    startTime: '16:00',
    endTime: '17:00',
    subject: 'Mathematics',
    location: '',
    async save() {},
  };
  let ownerFilter;
  let conflictFilter;
  StudentPersonalTimetableEntry.findOne = (filter) => {
    ownerFilter = filter;
    return Promise.resolve(entry);
  };
  StudentPersonalTimetableEntry.exists = async (filter) => {
    conflictFilter = filter;
    return null;
  };
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    StudentPersonalTimetableEntry.findOne = originalFindOne;
    StudentPersonalTimetableEntry.exists = originalExists;
    SchoolAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await updatePersonalTimetableEntry({
    user: { _id: studentId, name: 'Student', email: 'student@example.test' },
    params: { entryId },
    body: { subject: 'Physics revision' },
  }, res, (error) => { throw error; });

  assert.deepEqual(ownerFilter, { _id: entryId, student: studentId });
  assert.equal(conflictFilter._id.$ne, entryId);
  assert.equal(entry.subject, 'Physics revision');
  assert.equal(res.body.entry.subject, 'Physics revision');
});

test('personal timetable routes explicitly reject non-student roles', async () => {
  const route = schoolRoutes.stack.find(({ route: item }) => item?.path === '/my-timetable' && item.methods.get);
  assert.ok(route);
  const studentOnly = route.route.stack[0].handle;

  for (const role of ['admin', 'superadmin', 'instructor']) {
    const res = response();
    let nextCalled = false;
    studentOnly({ user: { role } }, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  }
});

test('personal timetable model validates time, day, and subject', async () => {
  const entry = new StudentPersonalTimetableEntry({
    student: '2123456789abcdef01234567',
    dayOfWeek: 7,
    startTime: '8am',
    endTime: '09:00',
    subject: '',
  });
  await assert.rejects(entry.validate());
});
