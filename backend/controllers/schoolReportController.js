const SchoolClass = require('../models/SchoolClass');
const SchoolSavedReport = require('../models/SchoolSavedReport');
const { recordSchoolAudit } = require('../services/schoolAuditService');

const validationError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const validTypes = ['enrollment', 'attendance', 'fee_collection', 'outstanding_balances', 'examination_performance'];
const validDate = (value) => value === '' || (
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00.000Z`).getTime()) &&
  new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value
);
const validateReport = async (input) => {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const type = input.type;
  const classId = input.class || null;
  const startDate = input.startDate || '';
  const endDate = input.endDate || '';
  if (!name || name.length > 100) throw validationError('Report name is required and must be 100 characters or fewer');
  if (!validTypes.includes(type)) throw validationError('Select a valid report type');
  if (classId && !await SchoolClass.exists({ _id: classId })) throw validationError('Select a valid class');
  if (!validDate(startDate) || !validDate(endDate)) throw validationError('Enter valid report dates');
  if (startDate && endDate && startDate > endDate) throw validationError('Start date must be before end date');
  return { name, type, class: classId, startDate, endDate };
};
const handle = (action) => async (req, res, next) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') error.statusCode = 400;
    next(error);
  }
};

const listReports = handle(async (req, res) => {
  const reports = await SchoolSavedReport.find().populate('class', 'name').sort({ updatedAt: -1 }).lean();
  res.json({ reports });
});

const createReport = handle(async (req, res) => {
  const report = await SchoolSavedReport.create({ ...await validateReport(req.body || {}), createdBy: req.user._id });
  await report.populate('class', 'name');
  await recordSchoolAudit(req.user, 'report.created', 'saved_report', report._id, report.name);
  res.status(201).json({ report });
});

const updateReport = handle(async (req, res) => {
  const report = await SchoolSavedReport.findById(req.params.id);
  if (!report) throw validationError('Saved report not found', 404);
  Object.assign(report, await validateReport({ ...report.toObject(), ...(req.body || {}) }));
  await report.save();
  await report.populate('class', 'name');
  await recordSchoolAudit(req.user, 'report.updated', 'saved_report', report._id, report.name);
  res.json({ report });
});

const deleteReport = handle(async (req, res) => {
  const report = await SchoolSavedReport.findByIdAndDelete(req.params.id);
  if (!report) throw validationError('Saved report not found', 404);
  await recordSchoolAudit(req.user, 'report.deleted', 'saved_report', report._id, report.name);
  res.json({ message: 'Saved report deleted' });
});

module.exports = { createReport, deleteReport, listReports, updateReport };
