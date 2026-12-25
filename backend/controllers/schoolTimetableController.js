const mongoose = require('mongoose');
const SchoolClass = require('../models/SchoolClass');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');
const { recordSchoolAudit } = require('../services/schoolAuditService');

const isAdministrator = (user) => ['admin', 'superadmin'].includes(user.role);
const validationError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const isValidTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const studentRecord = (user) => {
  const admissionNumber = String(user.profile?.admissionNumber || user.profile?.studentId || '').toUpperCase();
  return {
    isActive: true,
    $or: [
      { user: user._id },
      ...(admissionNumber ? [{ admissionNumber }] : []),
    ],
  };
};

const classScopeFor = async (user) => {
  if (isAdministrator(user)) return null;
  if (user.role === 'instructor') {
    const classes = await SchoolClass.find({ teacher: user._id }).select('_id').lean();
    return classes.map(({ _id }) => String(_id));
  }
  const student = await SchoolStudent.findOne(studentRecord(user)).select('class').lean();
  return student ? [String(student.class)] : [];
};

const getManagedClass = async (classId, user) => {
  if (!mongoose.isValidObjectId(classId)) throw validationError('Select a valid class');
  const schoolClass = await SchoolClass.findById(classId).select('name grade teacher').lean();
  if (!schoolClass) throw validationError('Class not found', 404);
  if (!isAdministrator(user) && (
    user.role !== 'instructor' || String(schoolClass.teacher || '') !== String(user._id)
  )) {
    throw validationError('You are not assigned to this class', 403);
  }
  return schoolClass;
};

const validateEntry = ({ dayOfWeek, startTime, endTime, subject, location }) => {
  const parsedDay = typeof dayOfWeek === 'number'
    ? dayOfWeek
    : typeof dayOfWeek === 'string' && /^[0-6]$/.test(dayOfWeek)
      ? Number(dayOfWeek)
      : Number.NaN;
  if (!Number.isInteger(parsedDay) || parsedDay < 0 || parsedDay > 6) {
    throw validationError('Choose a valid day of the week');
  }
  if (!isValidTime(startTime) || !isValidTime(endTime) || startTime >= endTime) {
    throw validationError('Enter valid start and end times; the end must be later than the start');
  }
  if (typeof subject !== 'string' || !subject.trim() || subject.trim().length > 120) {
    throw validationError('Subject is required and must be 120 characters or fewer');
  }
  if (location !== undefined && (typeof location !== 'string' || location.trim().length > 250)) {
    throw validationError('Location must be 250 characters or fewer');
  }
  return { dayOfWeek: parsedDay, startTime, endTime, subject: subject.trim(), location: (location || '').trim() };
};

const ensureNoClassConflict = async ({ schoolClass, teacher, dayOfWeek, startTime, endTime, excludeId }) => {
  const overlap = {
    schoolClass,
    dayOfWeek,
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  };
  if (excludeId) overlap._id = { $ne: excludeId };
  if (await SchoolTimetableEntry.exists(overlap)) {
    throw validationError('This period overlaps another timetable entry for the class', 409);
  }
  if (teacher) {
    const otherClasses = await SchoolClass.find({ teacher, _id: { $ne: schoolClass } }).select('_id').lean();
    if (otherClasses.length && await SchoolTimetableEntry.exists({
      ...overlap,
      schoolClass: { $in: otherClasses.map(({ _id }) => _id) },
    })) {
      throw validationError('The assigned class teacher already has an overlapping period', 409);
    }
  }
};

const listTimetable = async (req, res, next) => {
  try {
    const classIds = await classScopeFor(req.user);
    let filter = {};
    if (classIds !== null) filter.schoolClass = { $in: classIds };
    if (req.query.classId !== undefined) {
      if (typeof req.query.classId !== 'string' || !mongoose.isValidObjectId(req.query.classId)) {
        throw validationError('Select a valid class');
      }
      if (classIds !== null && !classIds.includes(req.query.classId)) {
        throw validationError('You cannot view this class timetable', 403);
      }
      filter.schoolClass = req.query.classId;
    }

    const timetable = await SchoolTimetableEntry.find(filter)
      .populate({ path: 'schoolClass', select: 'name grade teacher', populate: { path: 'teacher', select: 'name' } })
      .sort({ dayOfWeek: 1, startTime: 1, schoolClass: 1 })
      .limit(1000)
      .lean();
    return res.status(200).json({ timetable });
  } catch (error) {
    return next(error);
  }
};

const createTimetableEntry = async (req, res, next) => {
  try {
    const { classId, dayOfWeek, startTime, endTime, subject, location } = req.body || {};
    const schoolClass = await getManagedClass(classId, req.user);
    const entry = validateEntry({ dayOfWeek, startTime, endTime, subject, location });
    await ensureNoClassConflict({ schoolClass: schoolClass._id, teacher: schoolClass.teacher, ...entry });
    const timetableEntry = await SchoolTimetableEntry.create({
      schoolClass: schoolClass._id,
      ...entry,
    });
    await recordSchoolAudit(req.user, 'timetable.created', 'timetable', timetableEntry._id, `${schoolClass.name}: ${entry.subject}`);
    await timetableEntry.populate({
      path: 'schoolClass',
      select: 'name grade teacher',
      populate: { path: 'teacher', select: 'name' },
    });
    return res.status(201).json({ timetableEntry });
  } catch (error) {
    return next(error);
  }
};

const updateTimetableEntry = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.entryId)) throw validationError('Invalid timetable entry ID');
    const timetableEntry = await SchoolTimetableEntry.findById(req.params.entryId);
    if (!timetableEntry) throw validationError('Timetable entry not found', 404);
    const { classId, dayOfWeek, startTime, endTime, subject, location } = req.body || {};
    const schoolClass = await getManagedClass(classId || String(timetableEntry.schoolClass), req.user);
    const entry = validateEntry({
      dayOfWeek: dayOfWeek === undefined ? timetableEntry.dayOfWeek : dayOfWeek,
      startTime: startTime === undefined ? timetableEntry.startTime : startTime,
      endTime: endTime === undefined ? timetableEntry.endTime : endTime,
      subject: subject === undefined ? timetableEntry.subject : subject,
      location: location === undefined ? timetableEntry.location : location,
    });
    await ensureNoClassConflict({
      schoolClass: schoolClass._id,
      teacher: schoolClass.teacher,
      ...entry,
      excludeId: timetableEntry._id,
    });
    timetableEntry.schoolClass = schoolClass._id;
    Object.assign(timetableEntry, entry);
    await timetableEntry.save();
    await recordSchoolAudit(req.user, 'timetable.updated', 'timetable', timetableEntry._id, `${schoolClass.name}: ${entry.subject}`);
    await timetableEntry.populate({
      path: 'schoolClass',
      select: 'name grade teacher',
      populate: { path: 'teacher', select: 'name' },
    });
    return res.status(200).json({ timetableEntry });
  } catch (error) {
    return next(error);
  }
};

const deleteTimetableEntry = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.entryId)) throw validationError('Invalid timetable entry ID');
    const timetableEntry = await SchoolTimetableEntry.findById(req.params.entryId);
    if (!timetableEntry) throw validationError('Timetable entry not found', 404);
    const schoolClass = await getManagedClass(String(timetableEntry.schoolClass), req.user);
    await timetableEntry.deleteOne();
    await recordSchoolAudit(req.user, 'timetable.deleted', 'timetable', timetableEntry._id, `${schoolClass.name}: ${timetableEntry.subject}`);
    return res.status(200).json({ message: 'Timetable entry removed' });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createTimetableEntry,
  deleteTimetableEntry,
  listTimetable,
  updateTimetableEntry,
};
