const test = require('node:test');
const assert = require('node:assert/strict');
const SchoolClass = require('../models/SchoolClass');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');
const schoolRoutes = require('../routes/schoolRoutes');
const { listTimetable, createTimetableEntry } = require('../controllers/schoolTimetableController');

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

const query = (result) => ({
  populate() { return this; },
  sort() { return this; },
  limit() { return this; },
  lean: async () => result,
});

test('instructor timetable reads are limited to assigned classes', async (t) => {
  const originalClassFind = SchoolClass.find;
  const originalEntryFind = SchoolTimetableEntry.find;
  const instructorId = '0123456789abcdef01234567';
  const classId = '1123456789abcdef01234567';
  let filter;

  SchoolClass.find = (queryFilter) => {
    assert.deepEqual(queryFilter, { teacher: instructorId });
    return { select: () => ({ lean: async () => [{ _id: classId }] }) };
  };
  SchoolTimetableEntry.find = (queryFilter) => {
    filter = queryFilter;
    return query([]);
  };
  t.after(() => {
    SchoolClass.find = originalClassFind;
    SchoolTimetableEntry.find = originalEntryFind;
  });

  const res = response();
  await listTimetable({
    user: { role: 'instructor', _id: instructorId },
    query: {},
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, { schoolClass: { $in: [classId] } });
  assert.deepEqual(res.body.timetable, []);
});

test('students can only request their own linked class timetable', async (t) => {
  const originalStudentFindOne = SchoolStudent.findOne;
  const originalEntryFind = SchoolTimetableEntry.find;
  const studentId = '2123456789abcdef01234567';
  const classId = '3123456789abcdef01234567';
  let filter;

  SchoolStudent.findOne = (queryFilter) => {
    assert.equal(queryFilter.isActive, true);
    return { select: () => ({ lean: async () => ({ class: classId }) }) };
  };
  SchoolTimetableEntry.find = (queryFilter) => {
    filter = queryFilter;
    return query([]);
  };
  t.after(() => {
    SchoolStudent.findOne = originalStudentFindOne;
    SchoolTimetableEntry.find = originalEntryFind;
  });

  const res = response();
  await listTimetable({
    user: { role: 'student', _id: studentId },
    query: {},
  }, res, (error) => { throw error; });

  assert.deepEqual(filter, { schoolClass: { $in: [classId] } });
});

test('instructors cannot request or modify classes outside their assignment', async (t) => {
  const originalClassFind = SchoolClass.find;
  const originalClassFindById = SchoolClass.findById;
  const originalEntryFind = SchoolTimetableEntry.find;
  const originalEntryCreate = SchoolTimetableEntry.create;
  const instructorId = '0123456789abcdef01234567';
  const assignedClassId = '1123456789abcdef01234567';
  const otherClassId = '2123456789abcdef01234567';
  let created = false;

  SchoolClass.find = () => ({ select: () => ({ lean: async () => [{ _id: assignedClassId }] }) });
  SchoolClass.findById = () => ({
    select: () => ({ lean: async () => ({ _id: otherClassId, name: 'Other class', teacher: '3123456789abcdef01234567' }) }),
  });
  SchoolTimetableEntry.find = () => query([]);
  SchoolTimetableEntry.create = async () => { created = true; };
  t.after(() => {
    SchoolClass.find = originalClassFind;
    SchoolClass.findById = originalClassFindById;
    SchoolTimetableEntry.find = originalEntryFind;
    SchoolTimetableEntry.create = originalEntryCreate;
  });

  let readError;
  await listTimetable({
    user: { role: 'instructor', _id: instructorId },
    query: { classId: otherClassId },
  }, response(), (error) => { readError = error; });
  assert.equal(readError.statusCode, 403);

  let writeError;
  await createTimetableEntry({
    user: { role: 'instructor', _id: instructorId },
    body: {
      classId: otherClassId,
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '08:40',
      subject: 'Mathematics',
    },
  }, response(), (error) => { writeError = error; });
  assert.equal(writeError.statusCode, 403);
  assert.equal(created, false);
});

test('timetable creation rejects invalid and overlapping periods', async (t) => {
  const originalClassFindById = SchoolClass.findById;
  const originalEntryExists = SchoolTimetableEntry.exists;
  const classId = '1123456789abcdef01234567';
  let conflictFilter;

  SchoolClass.findById = () => ({
    select: () => ({ lean: async () => ({ _id: classId, name: 'Grade 6', teacher: null }) }),
  });
  SchoolTimetableEntry.exists = async (filter) => {
    conflictFilter = filter;
    return { _id: 'existing-entry' };
  };
  t.after(() => {
    SchoolClass.findById = originalClassFindById;
    SchoolTimetableEntry.exists = originalEntryExists;
  });

  const res = response();
  await createTimetableEntry({
    user: { role: 'admin', _id: '2123456789abcdef01234567' },
    body: {
      classId,
      dayOfWeek: 1,
      startTime: '08:30',
      endTime: '09:00',
      subject: 'Mathematics',
    },
  }, res, (error) => {
    assert.equal(error.statusCode, 409);
  });
  assert.deepEqual(conflictFilter, {
    schoolClass: classId,
    dayOfWeek: 1,
    startTime: { $lt: '09:00' },
    endTime: { $gt: '08:30' },
  });

  let invalidError;
  await createTimetableEntry({
    user: { role: 'admin', _id: '2123456789abcdef01234567' },
    body: {
      classId,
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '08:00',
      subject: 'Mathematics',
    },
  }, response(), (error) => { invalidError = error; });
  assert.match(invalidError.message, /end must be later/i);

  let invalidDayError;
  await createTimetableEntry({
    user: { role: 'admin', _id: '2123456789abcdef01234567' },
    body: {
      classId,
      dayOfWeek: true,
      startTime: '08:00',
      endTime: '08:40',
      subject: 'Mathematics',
    },
  }, response(), (error) => { invalidDayError = error; });
  assert.match(invalidDayError.message, /valid day/i);
});

test('timetable periods cannot overlap for the same assigned class teacher', async (t) => {
  const originalClassFindById = SchoolClass.findById;
  const originalClassFind = SchoolClass.find;
  const originalEntryExists = SchoolTimetableEntry.exists;
  const classId = '1123456789abcdef01234567';
  const otherClassId = '2123456789abcdef01234567';
  const teacherId = '3123456789abcdef01234567';
  let overlapFilter;
  let existsCalls = 0;

  SchoolClass.findById = () => ({
    select: () => ({ lean: async () => ({ _id: classId, name: 'Grade 6', teacher: teacherId }) }),
  });
  SchoolClass.find = (filter) => {
    assert.deepEqual(filter, { teacher: teacherId, _id: { $ne: classId } });
    return { select: () => ({ lean: async () => [{ _id: otherClassId }] }) };
  };
  SchoolTimetableEntry.exists = async (filter) => {
    existsCalls += 1;
    if (existsCalls === 2) overlapFilter = filter;
    return existsCalls === 2 ? { _id: 'conflict' } : null;
  };
  t.after(() => {
    SchoolClass.findById = originalClassFindById;
    SchoolClass.find = originalClassFind;
    SchoolTimetableEntry.exists = originalEntryExists;
  });

  let receivedError;
  await createTimetableEntry({
    user: { role: 'admin', _id: '4123456789abcdef01234567' },
    body: {
      classId,
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '08:40',
      subject: 'Mathematics',
    },
  }, response(), (error) => { receivedError = error; });

  assert.equal(receivedError.statusCode, 409);
  assert.deepEqual(overlapFilter.schoolClass, { $in: [otherClassId] });
});

test('administrators can create validated timetable entries and audit the change', async (t) => {
  const originalClassFindById = SchoolClass.findById;
  const originalEntryExists = SchoolTimetableEntry.exists;
  const originalEntryCreate = SchoolTimetableEntry.create;
  const originalAuditCreate = SchoolAuditLog.create;
  const classId = '1123456789abcdef01234567';
  const createdEntry = {
    _id: '4123456789abcdef01234567',
    populate: async function populate() { return this; },
  };
  let createdFields;
  let auditRecord;

  SchoolClass.findById = () => ({
    select: () => ({ lean: async () => ({ _id: classId, name: 'Grade 6', teacher: null }) }),
  });
  SchoolTimetableEntry.exists = async () => null;
  SchoolTimetableEntry.create = async (fields) => {
    createdFields = fields;
    return createdEntry;
  };
  SchoolAuditLog.create = async (fields) => {
    auditRecord = fields;
    return {};
  };
  t.after(() => {
    SchoolClass.findById = originalClassFindById;
    SchoolTimetableEntry.exists = originalEntryExists;
    SchoolTimetableEntry.create = originalEntryCreate;
    SchoolAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await createTimetableEntry({
    user: {
      role: 'admin',
      _id: '2123456789abcdef01234567',
      name: 'School Admin',
      email: 'admin@example.test',
    },
    body: {
      classId,
      dayOfWeek: '1',
      startTime: '08:00',
      endTime: '08:40',
      subject: 'Mathematics',
      location: 'Room 2',
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(createdFields, {
    schoolClass: classId,
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '08:40',
    subject: 'Mathematics',
    location: 'Room 2',
  });
  assert.equal(auditRecord.action, 'timetable.created');
  assert.equal(auditRecord.entityType, 'timetable');
});

test('timetable model rejects invalid time formats and weekdays', async () => {
  const entry = new SchoolTimetableEntry({
    schoolClass: '1123456789abcdef01234567',
    dayOfWeek: 7,
    startTime: '8am',
    endTime: '09:00',
    subject: 'Mathematics',
  });

  await assert.rejects(entry.validate());
});

test('timetable write routes enforce the RBAC permission middleware', async () => {
  const route = schoolRoutes.stack.find(({ route: item }) => item?.path === '/timetable' && item.methods.post);
  assert.ok(route);
  const permissionMiddleware = route.route.stack[0].handle;
  const res = response();
  let nextCalled = false;

  await permissionMiddleware({
    user: { _id: '0123456789abcdef01234567', role: 'student' },
  }, res, () => { nextCalled = true; });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});
