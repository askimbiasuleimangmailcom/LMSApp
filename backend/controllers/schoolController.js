const mongoose = require('mongoose');
const SchoolClass = require('../models/SchoolClass');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const User = require('../models/User');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');
const { recordSchoolAudit } = require('../services/schoolAuditService');

const isAdministrator = (user) => ['admin', 'superadmin'].includes(user.role);
const validationError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const studentName = (student) => student ? `${student.firstName} ${student.lastName}` : 'Unknown student';
const parseAttendanceDate = (date) => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw validationError('Enter a valid attendance date');
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw validationError('Enter a valid attendance date');
  }
  return parsed;
};
const populateStudent = {
  path: 'student',
  select: 'firstName lastName admissionNumber class isDemo',
  populate: { path: 'class', select: 'name' },
};
const todayRange = () => {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { $gte: start, $lt: end };
};
const teacherClassIds = async (user) => {
  if (isAdministrator(user)) return null;
  const classes = await SchoolClass.find({ teacher: user._id }).select('_id').lean();
  return classes.map(({ _id }) => _id);
};
const studentRecord = (user) => {
  const admissionNumber = (user.profile?.admissionNumber || user.profile?.studentId || '').toUpperCase();
  return {
    $or: [
      { user: user._id },
      ...(admissionNumber ? [{ admissionNumber }] : []),
    ],
  };
};
const classScope = (classIds) => classIds === null ? {} : { class: { $in: classIds } };
const studentScope = async (user, classIds) => {
  if (isAdministrator(user)) return {};
  if (user.role === 'instructor') return classScope(classIds);
  const student = await SchoolStudent.findOne(studentRecord(user)).select('_id').lean();
  return student ? { student: student._id } : { student: null };
};
const visibleStudentFilter = async (user, classIds) => {
  if (isAdministrator(user)) return {};
  if (user.role === 'instructor') return classScope(classIds);
  return studentRecord(user);
};
const ensureTeacherOwnsClass = async (user, classId) => {
  if (isAdministrator(user)) return;
  if (user.role !== 'instructor' || !mongoose.isValidObjectId(classId)) {
    throw validationError('You are not assigned to this class', 403);
  }
  const assigned = await SchoolClass.exists({ _id: classId, teacher: user._id });
  if (!assigned) throw validationError('You are not assigned to this class', 403);
};
const ensureStudentInClass = async (studentId, classId) => {
  if (!mongoose.isValidObjectId(studentId)) throw validationError('Select a valid student');
  const student = await SchoolStudent.findById(studentId).select('_id class isActive').lean();
  if (!student || !student.isActive || String(student.class) !== String(classId)) {
    throw validationError('The selected student does not belong to this class');
  }
  return student;
};
const ensureStudentClassCapacity = async (classId, currentStudentId) => {
  const schoolClass = await SchoolClass.findById(classId).select('capacity').lean();
  if (!schoolClass) throw validationError('Select a valid class');
  const filter = { class: classId, isActive: true };
  if (currentStudentId) filter._id = { $ne: currentStudentId };
  const enrolled = await SchoolStudent.countDocuments(filter);
  if (enrolled >= schoolClass.capacity) throw validationError('This class has reached its student capacity', 409);
};
const nextAdmissionNumber = async () => {
  const year = new Date().getFullYear();
  const prefix = `SMS-${year}-`;
  const latest = await SchoolStudent.findOne({ admissionNumber: new RegExp(`^${prefix}\\d+$`) })
    .sort({ admissionNumber: -1 }).select('admissionNumber').lean();
  const next = latest ? Number(latest.admissionNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(next).padStart(4, '0')}`;
};
const validateGuardianPhone = (phone) => {
  if (phone && !/^\+?\d[\d\s().-]{5,20}$/.test(phone)) {
    throw validationError('Enter a valid guardian phone number');
  }
};
const ensureTeacherAccount = async (teacherId) => {
  if (teacherId && !await User.exists({ _id: teacherId, role: 'instructor', isActive: true })) {
    throw validationError('Select an active LMS instructor as the class teacher');
  }
};
const handle = (action) => async (req, res, next) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error.name === 'ValidationError') error.statusCode = 400;
    if (error.name === 'CastError') error.statusCode = 400;
    if (error.code === 11000) {
      error.statusCode = 409;
      error.message = 'A record with these details already exists';
    }
    next(error);
  }
};

const getOverview = handle(async (req, res) => {
  const admin = isAdministrator(req.user);
  const linkedStudents = req.user.role === 'student'
    ? await SchoolStudent.find(studentRecord(req.user)).select('_id class').lean()
    : [];
  const classIds = admin
    ? null
    : req.user.role === 'instructor'
      ? await teacherClassIds(req.user)
      : linkedStudents.map(({ class: classId }) => classId);
  const visibleStudents = await visibleStudentFilter(req.user, classIds);
  const visibleRecords = await studentScope(req.user, classIds);
  const feeFilter = admin
    ? {}
    : req.user.role === 'student'
      ? { student: { $in: await SchoolStudent.find(visibleStudents).distinct('_id') } }
      : null;
  const attendanceScope = await studentScope(req.user, classIds);
  const [students, classes, teachers, attendance, fees, results, totalStudents, todayAttendance, feeTotal] = await Promise.all([
    SchoolStudent.find(visibleStudents)
      .select(req.user.role === 'instructor' ? '-guardianName -guardianPhone -address -user' : '')
      .sort({ createdAt: -1 }).limit(200)
      .populate('class', admin || req.user.role === 'student' ? 'name termFeeKes' : 'name')
      .populate('user', 'name email').lean(),
    admin
      ? SchoolClass.find().sort({ name: 1 }).populate('teacher', 'name email').lean()
      : SchoolClass.find({ _id: { $in: classIds || [] } })
        .select(req.user.role === 'instructor' ? '-termFeeKes' : '')
        .sort({ name: 1 }).populate('teacher', 'name email').lean(),
    admin ? User.find({ role: 'instructor', isActive: true }).select('name email profile.specialization profile.subjects').sort({ name: 1 }).lean() : [],
    SchoolAttendance.find({ ...attendanceScope, date: todayRange() }).populate(populateStudent).sort({ date: -1 }).limit(200).lean(),
    feeFilter ?     SchoolFeePayment.find({
      ...feeFilter,
      $or: [{ status: 'paid' }, { status: { $exists: false } }],
    }).populate(populateStudent).sort({ paidAt: -1 }).limit(100).lean() : [],
    SchoolResult.find(visibleRecords).populate(populateStudent).sort({ createdAt: -1 }).limit(100).lean(),
    SchoolStudent.countDocuments({ ...visibleStudents, isActive: true }),
    SchoolAttendance.countDocuments({ ...attendanceScope, date: todayRange() }),
    admin ? SchoolFeePayment.aggregate([
      { $match: { $or: [{ status: 'paid' }, { status: { $exists: false } }] } },
      { $group: { _id: null, total: { $sum: '$amountKes' } } },
    ]) : [],
  ]);
  const presentToday = attendance.filter(({ status }) => status === 'Present').length;
  const absentToday = attendance.filter(({ status }) => status === 'Absent').length;
  const canViewFinancials = admin || req.user.role === 'student';
  const paymentTotals = canViewFinancials ? await SchoolFeePayment.aggregate([
    {
      $match: {
        student: { $in: students.map(({ _id }) => _id) },
        $or: [{ status: 'paid' }, { status: { $exists: false } }],
      },
    },
    { $group: { _id: '$student', total: { $sum: '$amountKes' } } },
  ]) : [];
  const collectedKes = admin
    ? feeTotal[0]?.total || 0
    : canViewFinancials ? paymentTotals.reduce((sum, payment) => sum + payment.total, 0) : 0;
  const paidByStudent = new Map(paymentTotals.map(({ _id, total }) => [String(_id), total]));
  const feesRequiredKes = canViewFinancials ? students
    .filter(({ isActive }) => isActive)
    .reduce((sum, student) => sum + (student.class?.termFeeKes || 0), 0) : 0;
  const balances = canViewFinancials ? students.filter(({ isActive }) => isActive).map((student) => {
    const paidKes = paidByStudent.get(String(student._id)) || 0;
    const requiredKes = student.class?.termFeeKes || 0;
    return {
      student: student._id,
      studentName: `${student.firstName} ${student.lastName}`,
      admissionNumber: student.admissionNumber,
      className: student.class?.name || 'Unassigned',
      requiredKes,
      paidKes,
      balanceKes: Math.max(0, requiredKes - paidKes),
    };
  }) : [];
  res.json({
    summary: {
      students: totalStudents,
      teachers: admin ? teachers.length : classes.length,
      classes: classes.length,
      presentToday,
      absentToday,
      collectedKes,
      feesRequiredKes,
      outstandingKes: Math.max(0, feesRequiredKes - collectedKes),
      attendanceMarkedToday: todayAttendance,
    },
    students,
    classes,
    teachers,
    attendance,
    fees,
    results,
    balances,
  });
});

const listStudents = handle(async (req, res) => {
  const classIds = await teacherClassIds(req.user);
  const filter = isAdministrator(req.user)
    ? {}
    : req.user.role === 'instructor'
      ? classScope(classIds)
      : studentRecord(req.user);
  const students = await SchoolStudent.find(filter)
    .select(req.user.role === 'instructor' ? '-guardianName -guardianPhone -address -user' : '')
    .sort({ firstName: 1 }).populate('class', req.user.role === 'instructor' ? 'name' : 'name termFeeKes')
    .populate('user', 'name email').lean();
  res.json({ students });
});

const createStudent = handle(async (req, res) => {
  const { user, firstName, lastName, gender, dateOfBirth, class: classId, guardianName, guardianPhone, address } = req.body;
  if (user && !await User.exists({ _id: user, role: 'student' })) {
    throw validationError('Link only an existing student account');
  }
  validateGuardianPhone(guardianPhone);
  await ensureStudentClassCapacity(classId);
  const admissionNumber = String(req.body.admissionNumber || '').trim() || await nextAdmissionNumber();
  const studentFields = {
    admissionNumber, firstName, lastName, gender, dateOfBirth, class: classId, guardianName, guardianPhone, address,
  };
  if (user) studentFields.user = user;
  const student = await SchoolStudent.create(studentFields);
  await student.populate('class', 'name');
  await recordSchoolAudit(req.user, 'student.created', 'student', student._id, `${student.firstName} ${student.lastName}`);
  res.status(201).json({ student });
});

const updateStudent = handle(async (req, res) => {
  const { user, admissionNumber, firstName, lastName, gender, dateOfBirth, class: classId, guardianName, guardianPhone, address, isActive } = req.body;
  if (user && !await User.exists({ _id: user, role: 'student' })) {
    throw validationError('Link only an existing student account');
  }
  validateGuardianPhone(guardianPhone);
  if (classId) await ensureStudentClassCapacity(classId, req.params.id);
  const updates = { admissionNumber, firstName, lastName, gender, dateOfBirth, class: classId, guardianName, guardianPhone, address, isActive };
  Object.keys(updates).forEach((key) => updates[key] === undefined && delete updates[key]);
  if (user) updates.user = user;
  else if (user === null || user === '') updates.$unset = { user: 1 };
  const student = await SchoolStudent.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true }).populate('class', 'name');
  if (!student) throw validationError('Student not found', 404);
  await recordSchoolAudit(req.user, 'student.updated', 'student', student._id, `${student.firstName} ${student.lastName}`);
  res.json({ student });
});

const deleteStudent = handle(async (req, res) => {
  const student = await SchoolStudent.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!student) throw validationError('Student not found', 404);
  await recordSchoolAudit(req.user, 'student.deactivated', 'student', student._id, `${student.firstName} ${student.lastName}`);
  res.json({ student });
});

const createClass = handle(async (req, res) => {
  const { name, grade, teacher, capacity, termFeeKes } = req.body;
  await ensureTeacherAccount(teacher);
  const schoolClass = await SchoolClass.create({ name, grade, teacher: teacher || null, capacity, termFeeKes });
  await schoolClass.populate('teacher', 'name email');
  await recordSchoolAudit(req.user, 'class.created', 'class', schoolClass._id, schoolClass.name);
  res.status(201).json({ schoolClass });
});

const updateClass = handle(async (req, res) => {
  const { name, grade, teacher, capacity, termFeeKes } = req.body;
  await ensureTeacherAccount(teacher);
  const updates = { name, grade, teacher: teacher || null, capacity, termFeeKes };
  Object.keys(updates).forEach((key) => updates[key] === undefined && delete updates[key]);
  const schoolClass = await SchoolClass.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true }).populate('teacher', 'name email');
  if (!schoolClass) throw validationError('Class not found', 404);
  await recordSchoolAudit(req.user, 'class.updated', 'class', schoolClass._id, schoolClass.name);
  res.json({ schoolClass });
});

const deleteClass = handle(async (req, res) => {
  const hasStudents = await SchoolStudent.exists({ class: req.params.id });
  if (hasStudents) throw validationError('Move or remove this class’s students before deleting the class', 409);
  if (await SchoolTimetableEntry.exists({ schoolClass: req.params.id })) {
    throw validationError('Remove this class’s timetable entries before deleting the class', 409);
  }
  const schoolClass = await SchoolClass.findByIdAndDelete(req.params.id);
  if (!schoolClass) throw validationError('Class not found', 404);
  await recordSchoolAudit(req.user, 'class.deleted', 'class', schoolClass._id, schoolClass.name);
  res.json({ schoolClass });
});

const createAttendance = handle(async (req, res) => {
  const { student: studentId, class: classId, date, status } = req.body;
  const attendanceDate = parseAttendanceDate(date);
  await ensureTeacherOwnsClass(req.user, classId);
  await ensureStudentInClass(studentId, classId);
  const attendance = await SchoolAttendance.findOneAndUpdate(
    { student: studentId, date: attendanceDate },
    { student: studentId, class: classId, date: attendanceDate, status, recordedBy: req.user._id },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).populate(populateStudent);
  await recordSchoolAudit(req.user, 'attendance.saved', 'attendance', attendance._id, studentName(attendance.student), `${date}: ${status}`);
  res.status(201).json({ attendance });
});

const updateAttendance = handle(async (req, res) => {
  const attendance = await SchoolAttendance.findById(req.params.id).populate('student', 'firstName lastName');
  if (!attendance) throw validationError('Attendance record not found', 404);
  const classId = req.body.class || attendance.class;
  const studentId = req.body.student || attendance.student._id;
  const date = req.body.date ? parseAttendanceDate(req.body.date) : attendance.date;
  await ensureTeacherOwnsClass(req.user, classId);
  await ensureStudentInClass(studentId, classId);
  if (req.body.class !== undefined) attendance.class = classId;
  if (req.body.student !== undefined) attendance.student = studentId;
  if (req.body.date !== undefined) attendance.date = date;
  if (req.body.status !== undefined) attendance.status = req.body.status;
  attendance.recordedBy = req.user._id;
  await attendance.save();
  await attendance.populate(populateStudent);
  await recordSchoolAudit(req.user, 'attendance.updated', 'attendance', attendance._id, studentName(attendance.student), `${attendance.date.toISOString().slice(0, 10)}: ${attendance.status}`);
  res.json({ attendance });
});

const deleteAttendance = handle(async (req, res) => {
  const attendance = await SchoolAttendance.findById(req.params.id).populate('student', 'firstName lastName');
  if (!attendance) throw validationError('Attendance record not found', 404);
  await ensureTeacherOwnsClass(req.user, attendance.class);
  await attendance.deleteOne();
  await recordSchoolAudit(req.user, 'attendance.deleted', 'attendance', attendance._id, studentName(attendance.student));
  res.json({ message: 'Attendance record deleted' });
});

const createFeePayment = handle(async (req, res) => {
  const { student: studentId, amountKes, term, reference, paidAt } = req.body;
  const student = await SchoolStudent.findOne({ _id: studentId, isActive: true }).select('_id').lean();
  if (!student) throw validationError('Select an active student');
  const payment = await SchoolFeePayment.create({ student: studentId, amountKes, term, reference, paidAt, recordedBy: req.user._id });
  await payment.populate(populateStudent);
  await recordSchoolAudit(req.user, 'fee.created', 'fee_payment', payment._id, studentName(payment.student), `${payment.amountKes} KES · ${payment.term}`);
  res.status(201).json({ payment });
});

const updateFeePayment = handle(async (req, res) => {
  const payment = await SchoolFeePayment.findById(req.params.id);
  if (!payment) throw validationError('Fee payment not found', 404);
  const { student: studentId, amountKes, term, reference, paidAt } = req.body;
  if (studentId !== undefined) {
    const student = await SchoolStudent.findOne({ _id: studentId, isActive: true }).select('_id').lean();
    if (!student) throw validationError('Select an active student');
    payment.student = studentId;
  }
  if (amountKes !== undefined) payment.amountKes = amountKes;
  if (term !== undefined) payment.term = term;
  if (reference !== undefined) payment.reference = reference;
  if (paidAt !== undefined) payment.paidAt = paidAt;
  payment.recordedBy = req.user._id;
  await payment.save();
  await payment.populate(populateStudent);
  await recordSchoolAudit(req.user, 'fee.updated', 'fee_payment', payment._id, studentName(payment.student), `${payment.amountKes} KES · ${payment.term}`);
  res.json({ payment });
});

const deleteFeePayment = handle(async (req, res) => {
  const payment = await SchoolFeePayment.findById(req.params.id).populate('student', 'firstName lastName');
  if (!payment) throw validationError('Fee payment not found', 404);
  await payment.deleteOne();
  await recordSchoolAudit(req.user, 'fee.deleted', 'fee_payment', payment._id, studentName(payment.student), `${payment.amountKes} KES · ${payment.term}`);
  res.json({ message: 'Fee payment deleted' });
});

const createResult = handle(async (req, res) => {
  const { student: studentId, class: classId, exam, subject, marks, maxMarks } = req.body;
  await ensureTeacherOwnsClass(req.user, classId);
  await ensureStudentInClass(studentId, classId);
  if (Number(marks) > Number(maxMarks || 100)) throw validationError('Marks cannot exceed the maximum marks');
  const result = await SchoolResult.findOneAndUpdate(
    { student: studentId, exam, subject },
    { student: studentId, class: classId, exam, subject, marks, maxMarks: maxMarks || 100, recordedBy: req.user._id },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).populate(populateStudent);
  await recordSchoolAudit(req.user, 'result.saved', 'result', result._id, `${studentName(result.student)} · ${result.exam} · ${result.subject}`, `${result.marks}/${result.maxMarks}`);
  res.status(201).json({ result });
});

const updateResult = handle(async (req, res) => {
  const result = await SchoolResult.findById(req.params.id).populate('student', 'firstName lastName');
  if (!result) throw validationError('Examination result not found', 404);
  const classId = req.body.class || result.class;
  const studentId = req.body.student || result.student._id;
  await ensureTeacherOwnsClass(req.user, classId);
  await ensureStudentInClass(studentId, classId);
  for (const field of ['class', 'student', 'exam', 'subject', 'marks', 'maxMarks']) {
    if (req.body[field] !== undefined) result[field] = req.body[field];
  }
  if (Number(result.marks) > Number(result.maxMarks)) throw validationError('Marks cannot exceed the maximum marks');
  result.recordedBy = req.user._id;
  await result.save();
  await result.populate(populateStudent);
  await recordSchoolAudit(req.user, 'result.updated', 'result', result._id, `${studentName(result.student)} · ${result.exam} · ${result.subject}`, `${result.marks}/${result.maxMarks}`);
  res.json({ result });
});

const deleteResult = handle(async (req, res) => {
  const result = await SchoolResult.findById(req.params.id).populate('student', 'firstName lastName');
  if (!result) throw validationError('Examination result not found', 404);
  await ensureTeacherOwnsClass(req.user, result.class);
  await result.deleteOne();
  await recordSchoolAudit(req.user, 'result.deleted', 'result', result._id, `${studentName(result.student)} · ${result.exam} · ${result.subject}`);
  res.json({ message: 'Examination result deleted' });
});

const listAccounts = handle(async (req, res) => {
  const [students, teachers] = await Promise.all([
    User.find({ role: 'student', isActive: true }).select('name email profile.admissionNumber').sort({ name: 1 }).lean(),
    User.find({ role: 'instructor', isActive: true }).select('name email profile.specialization profile.subjects').sort({ name: 1 }).lean(),
  ]);
  res.json({ students, teachers });
});

module.exports = {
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
};
