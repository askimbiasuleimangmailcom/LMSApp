const express = require('express');
const {
  createAttendance,
  createClass,
  createFeePayment,
  createResult,
  createStudent,
  deleteAttendance,
  deleteClass,
  deleteFeePayment,
  deleteStudent,
  deleteResult,
  getOverview,
  listAccounts,
  listStudents,
  updateAttendance,
  updateClass,
  updateFeePayment,
  updateResult,
  updateStudent,
} = require('../controllers/schoolController');
const {
  addColumn,
  bulkDeleteRows,
  bulkUpdateRows,
  createTableSnapshot,
  createRow,
  createTable,
  deleteColumn,
  deleteRow,
  deleteTable,
  duplicateTable,
  listRows,
  listRowsQuery,
  listTableSnapshots,
  listTables,
  restoreTableSnapshot,
  updateColumn,
  updateRow,
  updateTable,
} = require('../controllers/schoolCustomDataController');
const {
  getSchoolBranding,
  removeSchoolLogo,
  updateSchoolBranding,
  uploadSchoolLogo,
} = require('../controllers/schoolBrandingController');
const { createReport, deleteReport, listReports, updateReport } = require('../controllers/schoolReportController');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolClass = require('../models/SchoolClass');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const SchoolStudent = require('../models/SchoolStudent');
const User = require('../models/User');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const auditDateFilter = require('../utils/auditDateFilter');
const brandingLogoUpload = require('../middleware/brandingLogoUpload');
const {
  createTimetableEntry,
  deleteTimetableEntry,
  listTimetable,
  updateTimetableEntry,
} = require('../controllers/schoolTimetableController');
const {
  createPersonalTimetableEntry,
  deletePersonalTimetableEntry,
  listPersonalTimetable,
  updatePersonalTimetableEntry,
} = require('../controllers/studentPersonalTimetableController');

const router = express.Router();
const isAdministrator = (user) => ['admin', 'superadmin'].includes(user.role);
const administratorOnly = (req, res, next) => {
  if (isAdministrator(req.user)) return next();
  return res.status(403).json({ message: 'Access denied for this role' });
};
const studentOnly = (req, res, next) => {
  if (req.user?.role === 'student') return next();
  return res.status(403).json({ message: 'Personal timetables are available only to the signed-in student' });
};
const handle = (action) => async (req, res, next) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') error.statusCode = 400;
    next(error);
  }
};
const classIdsFor = async (user) => {
  if (isAdministrator(user)) return null;
  const classes = await SchoolClass.find({ teacher: user._id }).select('_id').lean();
  return classes.map(({ _id }) => _id);
};
const ownStudentIds = async (user) => {
  const admissionNumber = (user.profile?.admissionNumber || user.profile?.studentId || '').toUpperCase();
  const match = await SchoolStudent.findOne({
    $or: [{ user: user._id }, ...(admissionNumber ? [{ admissionNumber }] : [])],
  }).select('_id').lean();
  return match ? [match._id] : [];
};
const visibleRecordFilter = async (req) => {
  if (isAdministrator(req.user)) return {};
  if (req.user.role === 'instructor') return { class: { $in: await classIdsFor(req.user) } };
  return { student: { $in: await ownStudentIds(req.user) } };
};

router.use(protect, authorize('admin', 'instructor', 'student'));
router.get('/overview', getOverview);
router.get('/students', listStudents);
router.post('/students', administratorOnly, createStudent);
router.patch('/students/:id', administratorOnly, updateStudent);
router.delete('/students/:id', administratorOnly, deleteStudent);
router.post('/classes', administratorOnly, createClass);
router.patch('/classes/:id', administratorOnly, updateClass);
router.delete('/classes/:id', administratorOnly, deleteClass);
router.get('/my-timetable', studentOnly, requirePermission('school.personal-timetable.read'), listPersonalTimetable);
router.post('/my-timetable', studentOnly, requirePermission('school.personal-timetable.manage'), createPersonalTimetableEntry);
router.patch('/my-timetable/:entryId', studentOnly, requirePermission('school.personal-timetable.manage'), updatePersonalTimetableEntry);
router.delete('/my-timetable/:entryId', studentOnly, requirePermission('school.personal-timetable.manage'), deletePersonalTimetableEntry);
router.get('/timetable', requirePermission('school.timetable.read'), listTimetable);
router.post('/timetable', requirePermission('school.timetable.manage'), createTimetableEntry);
router.patch('/timetable/:entryId', requirePermission('school.timetable.manage'), updateTimetableEntry);
router.delete('/timetable/:entryId', requirePermission('school.timetable.manage'), deleteTimetableEntry);
router.post('/attendance', createAttendance);
router.patch('/attendance/:id', updateAttendance);
router.delete('/attendance/:id', deleteAttendance);
router.get('/attendance', handle(async (req, res) => {
  const filters = [await visibleRecordFilter(req)];
  if (req.query.class !== undefined) {
    if (typeof req.query.class !== 'string') throw Object.assign(new Error('Select a valid class'), { statusCode: 400 });
    filters.push({ class: req.query.class });
  }
  if (req.query.date !== undefined) {
    const date = req.query.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw Object.assign(new Error('Enter a valid attendance date'), { statusCode: 400 });
    }
    const start = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== date) {
      throw Object.assign(new Error('Enter a valid attendance date'), { statusCode: 400 });
    }
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    filters.push({ date: { $gte: start, $lt: end } });
  }
  res.json({
    attendance: await SchoolAttendance.find({ $and: filters })
      .populate({ path: 'student', populate: { path: 'class', select: 'name' } })
      .sort({ date: -1 }).limit(500).lean(),
  });
}));
router.post('/fees', administratorOnly, createFeePayment);
router.patch('/fees/:id', administratorOnly, updateFeePayment);
router.delete('/fees/:id', administratorOnly, deleteFeePayment);
router.get('/fees', handle(async (req, res) => {
  if (req.user.role === 'instructor') return res.status(403).json({ message: 'Access denied for this role' });
  const filter = await visibleRecordFilter(req);
  res.json({ fees: await SchoolFeePayment.find(filter).populate({ path: 'student', populate: { path: 'class', select: 'name' } }).sort({ paidAt: -1 }).limit(500).lean() });
}));
router.post('/results', createResult);
router.patch('/results/:id', updateResult);
router.delete('/results/:id', deleteResult);
router.get('/results', handle(async (req, res) => {
  const filter = await visibleRecordFilter(req);
  res.json({ results: await SchoolResult.find(filter).populate({ path: 'student', populate: { path: 'class', select: 'name' } }).sort({ createdAt: -1 }).limit(500).lean() });
}));
router.get('/teachers', handle(async (req, res) => {
  if (!isAdministrator(req.user)) return res.status(403).json({ message: 'Access denied for this role' });
  const teachers = await User.find({ role: 'instructor', isActive: true })
    .select('name email profile.specialization profile.subjects').sort({ name: 1 }).lean();
  res.json({ teachers });
}));
router.get('/accounts', administratorOnly, listAccounts);
router.get('/branding', getSchoolBranding);
router.patch('/branding', administratorOnly, updateSchoolBranding);
router.post('/branding/logo', administratorOnly, brandingLogoUpload, uploadSchoolLogo);
router.delete('/branding/logo', administratorOnly, removeSchoolLogo);
router.get('/audit-history', administratorOnly, handle(async (req, res) => {
  const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
  const filter = auditDateFilter(req.query);
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expression = new RegExp(escaped, 'i');
    filter.$or = [
      { actorName: expression },
      { actorEmail: expression },
      { action: expression },
      { entityType: expression },
      { entityName: expression },
      { details: expression },
    ];
  }
  const [logs, total] = await Promise.all([
    SchoolAuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SchoolAuditLog.countDocuments(filter),
  ]);
  res.json({ logs, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}));
router.get('/reports', administratorOnly, listReports);
router.post('/reports', administratorOnly, createReport);
router.patch('/reports/:id', administratorOnly, updateReport);
router.delete('/reports/:id', administratorOnly, deleteReport);
router.get('/custom-tables', administratorOnly, listTables);
router.post('/custom-tables', administratorOnly, createTable);
router.post('/custom-tables/:tableId/duplicate', administratorOnly, duplicateTable);
router.post('/custom-tables/:tableId/versions', administratorOnly, createTableSnapshot);
router.get('/custom-tables/:tableId/versions', administratorOnly, listTableSnapshots);
router.post('/custom-tables/:tableId/versions/:snapshotId/restore', administratorOnly, restoreTableSnapshot);
router.patch('/custom-tables/:tableId', administratorOnly, updateTable);
router.delete('/custom-tables/:tableId', administratorOnly, deleteTable);
router.post('/custom-tables/:tableId/columns', administratorOnly, addColumn);
router.patch('/custom-tables/:tableId/columns/:columnId', administratorOnly, updateColumn);
router.delete('/custom-tables/:tableId/columns/:columnId', administratorOnly, deleteColumn);
router.get('/custom-tables/:tableId/rows', administratorOnly, listRows);
router.get('/custom-tables/:tableId/rows/query', administratorOnly, listRowsQuery);
router.patch('/custom-tables/:tableId/rows/bulk-update', administratorOnly, bulkUpdateRows);
router.post('/custom-tables/:tableId/rows/bulk-delete', administratorOnly, bulkDeleteRows);
router.post('/custom-tables/:tableId/rows', administratorOnly, createRow);
router.patch('/custom-tables/:tableId/rows/:rowId', administratorOnly, updateRow);
router.delete('/custom-tables/:tableId/rows/:rowId', administratorOnly, deleteRow);

module.exports = router;
