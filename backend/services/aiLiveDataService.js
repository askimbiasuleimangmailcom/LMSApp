const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Course = require('../models/Course');
const CourseEvent = require('../models/CourseEvent');
const CourseResource = require('../models/CourseResource');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolClass = require('../models/SchoolClass');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');

const isAdministrator = (role) => ['admin', 'superadmin'].includes(role);
const MAX_RECORDS = 25;

const buildAiLiveDataContext = async (user) => {
  const administrative = isAdministrator(user.role);
  const courseFilter = administrative ? {} : { instructor: user._id };
  const classFilter = administrative ? {} : { teacher: user._id };

  const [courses, classes] = await Promise.all([
    Course.find(courseFilter).select('title status instructor lessons.title').sort({ updatedAt: -1 }).limit(MAX_RECORDS).lean(),
    SchoolClass.find(classFilter).select('name grade teacher capacity termFeeKes').sort({ name: 1 }).limit(MAX_RECORDS).lean(),
  ]);
  const courseIds = courses.map(({ _id }) => _id);
  const classIds = classes.map(({ _id }) => _id);
  const studentFilter = administrative ? {} : { class: { $in: classIds } };
  const assignedStudentIds = administrative
    ? []
    : await SchoolStudent.find(studentFilter).distinct('_id');

  const [students, assignments, events, resources, timetable, attendance, results, fees, announcements] = await Promise.all([
    SchoolStudent.find({ ...studentFilter, isActive: true })
      .select('firstName lastName admissionNumber class').populate('class', 'name').sort({ lastName: 1, firstName: 1 }).limit(MAX_RECORDS).lean(),
    Assignment.find({ course: { $in: courseIds } })
      .select('title dueAt maxPoints course').populate('course', 'title').sort({ dueAt: 1 }).limit(MAX_RECORDS).lean(),
    CourseEvent.find({ course: { $in: courseIds }, startsAt: { $gte: new Date(Date.now() - 7 * 86400000) } })
      .select('title startsAt endsAt location course').populate('course', 'title').sort({ startsAt: 1 }).limit(MAX_RECORDS).lean(),
    CourseResource.find({ course: { $in: courseIds } })
      .select('title description type url course').populate('course', 'title').sort({ createdAt: -1 }).limit(MAX_RECORDS).lean(),
    SchoolTimetableEntry.find({ schoolClass: { $in: classIds } })
      .select('schoolClass dayOfWeek startTime endTime subject location').populate('schoolClass', 'name').sort({ dayOfWeek: 1, startTime: 1 }).limit(MAX_RECORDS).lean(),
    SchoolAttendance.find({ class: { $in: classIds } })
      .select('student class date status').populate('student', 'firstName lastName admissionNumber').populate('class', 'name').sort({ date: -1 }).limit(MAX_RECORDS).lean(),
    SchoolResult.find(administrative ? {} : { class: { $in: classIds } })
      .select('student class exam subject marks maxMarks').populate('student', 'firstName lastName admissionNumber').populate('class', 'name').sort({ updatedAt: -1 }).limit(MAX_RECORDS).lean(),
    SchoolFeePayment.find(administrative
      ? { status: 'paid' }
      : { student: { $in: assignedStudentIds }, status: 'paid' })
      .select('student term amountKes status paidAt').populate('student', 'firstName lastName admissionNumber').sort({ paidAt: -1 }).limit(MAX_RECORDS).lean(),
    Announcement.find(administrative
      ? {}
      : { $or: [{ author: user._id }, { audiences: { $in: ['instructors', 'all'] } }] })
      .select('title body audiences createdAt').sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  const submissionFilter = { course: { $in: courseIds } };
  const submissions = await AssignmentSubmission.find(submissionFilter)
    .select('assignment course student points feedback gradedAt submittedAt')
    .populate('assignment', 'title maxPoints')
    .populate('student', 'name')
    .sort({ submittedAt: -1 })
    .limit(MAX_RECORDS)
    .lean();

  return {
    generatedAt: new Date().toISOString(),
    accessScope: administrative ? 'all LMS administrative records' : 'courses and classes assigned to this instructor',
    limits: `At most ${MAX_RECORDS} recent records per section; this snapshot is read-only and may be incomplete.`,
    courses: courses.map(({ title, status, lessons }) => ({ title, status, lessonCount: lessons?.length || 0 })),
    classes: classes.map(({ name, grade, capacity }) => ({ name, grade, capacity })),
    students: students.map(({ firstName, lastName, admissionNumber, class: schoolClass }) => ({
      name: `${firstName} ${lastName}`,
      admissionNumber,
      className: schoolClass?.name || '',
    })),
    assignments: assignments.map(({ title, dueAt, maxPoints, course }) => ({
      title, dueAt, maxPoints, course: course?.title || '',
    })),
    submissions: submissions.map(({ assignment, student, points, gradedAt, submittedAt }) => ({
      assignment: assignment?.title || '',
      student: student?.name || '',
      points,
      graded: Boolean(gradedAt),
      submittedAt,
    })),
    courseEvents: events.map(({ title, startsAt, endsAt, location, course }) => ({
      title, startsAt, endsAt, location, course: course?.title || '',
    })),
    resources: resources.map(({ title, description, type, url, course }) => ({
      title, description: (description || '').slice(0, 400), type, url, course: course?.title || '',
    })),
    schoolTimetable: timetable.map(({ schoolClass, dayOfWeek, startTime, endTime, subject, location }) => ({
      className: schoolClass?.name || '', dayOfWeek, startTime, endTime, subject, location,
    })),
    attendance: attendance.map(({ student, schoolClass, date, status }) => ({
      student: student ? `${student.firstName} ${student.lastName}` : '',
      admissionNumber: student?.admissionNumber || '',
      className: schoolClass?.name || '', date, status,
    })),
    results: results.map(({ student, schoolClass, exam, subject, marks, maxMarks }) => ({
      student: student ? `${student.firstName} ${student.lastName}` : '',
      admissionNumber: student?.admissionNumber || '',
      className: schoolClass?.name || '', exam, subject, marks, maxMarks,
    })),
    fees: fees.map(({ student, term, amountKes, status, paidAt }) => ({
      student: student ? `${student.firstName} ${student.lastName}` : '',
      admissionNumber: student?.admissionNumber || '',
      term, amountKes, status, paidAt,
    })),
    announcements: announcements.map(({ title, body, audiences, createdAt }) => ({
      title, body: body.slice(0, 600), audiences, createdAt,
    })),
  };
};

module.exports = { buildAiLiveDataContext };
