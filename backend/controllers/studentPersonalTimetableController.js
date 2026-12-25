const mongoose = require('mongoose');
const StudentPersonalTimetableEntry = require('../models/StudentPersonalTimetableEntry');
const { recordSchoolAudit } = require('../services/schoolAuditService');

const validationError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const allowedFields = new Set(['dayOfWeek', 'startTime', 'endTime', 'subject', 'location']);

const validateEntry = (input, existing = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw validationError('Enter valid timetable details');
  }
  if (Object.keys(input).some((field) => !allowedFields.has(field))) {
    throw validationError('Only timetable day, time, subject, and location can be changed');
  }

  const dayValue = input.dayOfWeek === undefined ? existing.dayOfWeek : input.dayOfWeek;
  const dayOfWeek = typeof dayValue === 'number'
    ? dayValue
    : typeof dayValue === 'string' && /^[0-6]$/.test(dayValue)
      ? Number(dayValue)
      : Number.NaN;
  const startTime = input.startTime === undefined ? existing.startTime : input.startTime;
  const endTime = input.endTime === undefined ? existing.endTime : input.endTime;
  const subject = input.subject === undefined ? existing.subject : input.subject;
  const location = input.location === undefined ? existing.location || '' : input.location;

  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    throw validationError('Choose a valid day of the week');
  }
  if (
    typeof startTime !== 'string' ||
    typeof endTime !== 'string' ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) ||
    startTime >= endTime
  ) {
    throw validationError('Enter valid start and end times; the end must be later than the start');
  }
  if (typeof subject !== 'string' || !subject.trim() || subject.trim().length > 120) {
    throw validationError('Subject or activity is required and must be 120 characters or fewer');
  }
  if (typeof location !== 'string' || location.trim().length > 250) {
    throw validationError('Location must be 250 characters or fewer');
  }

  return {
    dayOfWeek,
    startTime,
    endTime,
    subject: subject.trim(),
    location: location.trim(),
  };
};

const serializeEntry = (entry) => ({
  _id: String(entry._id),
  dayOfWeek: entry.dayOfWeek,
  startTime: entry.startTime,
  endTime: entry.endTime,
  subject: entry.subject,
  location: entry.location || '',
});

const ensureNoPersonalOverlap = async ({ student, entry, excludeId }) => {
  const filter = {
    student,
    dayOfWeek: entry.dayOfWeek,
    startTime: { $lt: entry.endTime },
    endTime: { $gt: entry.startTime },
  };
  if (excludeId) filter._id = { $ne: excludeId };
  if (await StudentPersonalTimetableEntry.exists(filter)) {
    throw validationError('This period overlaps another entry in your personal timetable', 409);
  }
};

const listPersonalTimetable = async (req, res, next) => {
  try {
    const entries = await StudentPersonalTimetableEntry.find({ student: req.user._id })
      .sort({ dayOfWeek: 1, startTime: 1 })
      .lean();
    return res.status(200).json({ entries: entries.map(serializeEntry) });
  } catch (error) {
    return next(error);
  }
};

const createPersonalTimetableEntry = async (req, res, next) => {
  try {
    const entry = validateEntry(req.body);
    await ensureNoPersonalOverlap({ student: req.user._id, entry });
    const created = await StudentPersonalTimetableEntry.create({
      student: req.user._id,
      ...entry,
    });
    await recordSchoolAudit(
      req.user,
      'personal_timetable.created',
      'personal_timetable',
      created._id,
      'Personal timetable entry',
    );
    return res.status(201).json({ entry: serializeEntry(created) });
  } catch (error) {
    return next(error);
  }
};

const updatePersonalTimetableEntry = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.entryId)) {
      throw validationError('Invalid personal timetable entry ID');
    }
    const existing = await StudentPersonalTimetableEntry.findOne({
      _id: req.params.entryId,
      student: req.user._id,
    });
    if (!existing) throw validationError('Personal timetable entry not found', 404);

    const entry = validateEntry(req.body, existing);
    await ensureNoPersonalOverlap({
      student: req.user._id,
      entry,
      excludeId: existing._id,
    });
    Object.assign(existing, entry);
    await existing.save();
    await recordSchoolAudit(
      req.user,
      'personal_timetable.updated',
      'personal_timetable',
      existing._id,
      'Personal timetable entry',
    );
    return res.status(200).json({ entry: serializeEntry(existing) });
  } catch (error) {
    return next(error);
  }
};

const deletePersonalTimetableEntry = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.entryId)) {
      throw validationError('Invalid personal timetable entry ID');
    }
    const entry = await StudentPersonalTimetableEntry.findOneAndDelete({
      _id: req.params.entryId,
      student: req.user._id,
    });
    if (!entry) throw validationError('Personal timetable entry not found', 404);
    await recordSchoolAudit(
      req.user,
      'personal_timetable.deleted',
      'personal_timetable',
      entry._id,
      'Personal timetable entry',
    );
    return res.status(200).json({ message: 'Personal timetable entry deleted' });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createPersonalTimetableEntry,
  deletePersonalTimetableEntry,
  listPersonalTimetable,
  updatePersonalTimetableEntry,
};
