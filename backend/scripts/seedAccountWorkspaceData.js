require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Course = require('../models/Course');
const CourseEvent = require('../models/CourseEvent');
const CourseResource = require('../models/CourseResource');
const DiscussionPost = require('../models/DiscussionPost');
const Enrollment = require('../models/Enrollment');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolClass = require('../models/SchoolClass');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const SchoolSavedReport = require('../models/SchoolSavedReport');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');
const SheetData = require('../models/SheetData');
const User = require('../models/User');
const Workbook = require('../models/Workbook');

const ACCOUNT_EMAILS = {
  instructor: 'rehabsadik31@gmail.com',
  student: 'kumeabdu08@gmail.com',
  additional: 'kumeabdu080@gmail.com',
};

const courseContent = [
  {
    key: 'mathematics',
    title: 'Mathematics Foundations and Problem Solving',
    description: 'A practical course in mathematical reasoning, number, algebra, geometry, and statistics with clear worked examples and formative practice.',
    lessons: [
      ['Number, ratio, and estimation', 'Use fractions, decimals, percentages, ratios, and estimation to solve everyday and academic problems. Show working and check that answers are reasonable.'],
      ['Algebra and linear equations', 'Translate relationships into expressions, simplify like terms, solve linear equations, and verify solutions by substitution.'],
      ['Geometry and measurement', 'Apply angle facts, perimeter, area, scale, and unit conversions. Explain which measurements and properties support each solution.'],
      ['Statistics and data interpretation', 'Organise data, calculate mean and median, read charts, and distinguish conclusions supported by a sample from assumptions.'],
    ],
  },
  {
    key: 'solar-energy',
    title: 'Introduction to Solar Energy Systems',
    description: 'An introductory, safety-conscious course on solar energy, photovoltaic components, basic system sizing, and responsible maintenance.',
    lessons: [
      ['Solar energy and photovoltaic cells', 'Explain how sunlight is converted to electrical energy and compare the factors that affect panel output.'],
      ['System components and safe operation', 'Identify panels, charge controllers, batteries, inverters, and loads. Follow manufacturer guidance and never work on energized equipment.'],
      ['Estimating energy needs', 'Estimate daily energy use from appliance power and operating time, then describe why sizing requires a safety margin and qualified review.'],
      ['Maintenance and environmental responsibility', 'Describe safe visual inspection, record keeping, battery care according to its manufacturer, and responsible end-of-life recycling.'],
    ],
  },
];

const seedScopeFor = (email) => `requested-accounts:${crypto.createHash('sha256').update(email).digest('hex').slice(0, 12)}`;
const accountName = (user) => String(user.name || user.email.split('@')[0]).trim();

const upsertBySeedKey = async (Model, record) => {
  const existing = await Model.findOne({ seedKey: record.seedKey });
  if (existing) return existing;
  return Model.create(record);
};

const makeLessons = (units) => units.map(([title, content], index) => ({
  title,
  content,
  order: index,
  duration: 35,
  objectives: [`Explain the key ideas in ${title.toLowerCase()}.`, 'Apply the concept to a suitable example.'],
  keyTakeaways: ['Use evidence and show reasoning.', 'Check assumptions and the final result.'],
}));

const ensureCourse = async (owner, definition, scope) => upsertBySeedKey(Course, {
  seedKey: `${scope}:course:${definition.key}`,
  title: definition.title,
  description: definition.description,
  instructor: owner._id,
  accessType: 'free',
  priceKes: 0,
  status: 'published',
  lessons: makeLessons(definition.lessons),
});

const ensureSchoolClass = async (instructor, scope) => {
  const seedKey = `${scope}:class:main`;
  const existing = await SchoolClass.findOne({ seedKey });
  if (existing) return existing;
  return SchoolClass.create({
    seedKey,
    name: `STEM Learning Group ${scope.slice(-6)}`,
    grade: 'Secondary',
    teacher: instructor._id,
    capacity: 35,
    termFeeKes: 24000,
    isDemo: true,
  });
};

const ensureSchoolStudent = async (user, schoolClass, scope, index) => {
  const profileAdmission = String(user.profile?.admissionNumber || user.profile?.studentId || '')
    .trim()
    .toUpperCase();
  const existing = await SchoolStudent.findOne({
    $or: [
      { user: user._id },
      ...(profileAdmission ? [{ admissionNumber: profileAdmission }] : []),
    ],
  });
  if (existing) return existing;
  const names = accountName(user).split(/\s+/);
  const profile = user.profile || {};
  const gender = String(profile.gender || '').toLowerCase();
  return SchoolStudent.create({
    seedKey: `${scope}:school-student:${index + 1}`,
    user: user._id,
    admissionNumber: `LMS-${scope.slice(-6).toUpperCase()}-${String(index + 1).padStart(2, '0')}`,
    firstName: String(profile.firstName || names[0] || 'Learner').slice(0, 80),
    lastName: String(profile.lastName || names.slice(1).join(' ') || 'Student').slice(0, 80),
    gender: gender === 'female' ? 'Female' : gender === 'male' ? 'Male' : 'Other',
    dateOfBirth: profile.dateOfBirth || null,
    class: schoolClass._id,
    guardianName: profile.guardianName || '',
    guardianPhone: profile.guardianPhone || '',
    address: profile.address || '',
    isDemo: true,
  });
};

const ensureCourseWorkspace = async (course, instructor, students, definition, scope, index) => {
  const startsAt = new Date(Date.now() + (10 + index) * 86400000);
  startsAt.setHours(15, 0, 0, 0);
  const assignment = await upsertBySeedKey(Assignment, {
    seedKey: `${scope}:assignment:${definition.key}`,
    course: course._id,
    instructor: instructor._id,
    title: `${definition.title}: applied learning task`,
    instructions: 'Complete the task using the course lessons. Show your reasoning, cite the evidence or method you used, and check your result. Submit your own work for instructor feedback.',
    dueAt: new Date(startsAt.getTime() + 7 * 86400000),
    maxPoints: 50,
  });
  await upsertBySeedKey(CourseEvent, {
    seedKey: `${scope}:event:${definition.key}`,
    course: course._id,
    instructor: instructor._id,
    title: `${definition.title}: guided study session`,
    description: 'Review key concepts, work through examples, and bring questions from the current lessons.',
    startsAt,
    endsAt: new Date(startsAt.getTime() + 60 * 60000),
    location: 'Online course room',
  });
  await upsertBySeedKey(CourseResource, {
    seedKey: `${scope}:resource:${definition.key}`,
    course: course._id,
    instructor: instructor._id,
    title: `${definition.title}: study guide`,
    description: 'A starting point for further study. Check current curriculum and safety guidance before practical work.',
    type: 'link',
    url: 'https://www.kicd.ac.ke/',
  });
  await upsertBySeedKey(DiscussionPost, {
    seedKey: `${scope}:discussion:${definition.key}:prompt`,
    course: course._id,
    author: instructor._id,
    content: `Which idea from ${definition.title} would benefit from another worked example? Describe the point that is unclear and what you have already tried.`,
  });

  for (const student of students) {
    await Enrollment.updateOne(
      { student: student._id, course: course._id },
      { $setOnInsert: { student: student._id, course: course._id, accessType: 'free', progress: 25 } },
      { upsert: true, runValidators: true },
    );
    await upsertBySeedKey(DiscussionPost, {
      seedKey: `${scope}:discussion:${definition.key}:student:${String(student._id)}`,
      course: course._id,
      author: student._id,
      content: 'I reviewed the lesson examples and am working through the practice task. I will share my reasoning so we can compare approaches.',
    });
    const submission = await AssignmentSubmission.findOne({ assignment: assignment._id, student: student._id });
    if (!submission) {
      await AssignmentSubmission.create({
        assignment: assignment._id,
        course: course._id,
        student: student._id,
        text: 'I completed the practice task and checked my working against the lesson method.',
        points: 42,
        feedback: 'Clear method and a sensible check. Review the lesson notes for one small improvement.',
        gradedBy: instructor._id,
        gradedAt: new Date(),
        submittedAt: new Date(),
      });
    }
  }
  return assignment;
};

const ensureClassTimetable = async (schoolClassId, scope) => {
  for (const [dayOfWeek, dayName, startTime, endTime, subject, location] of [
    [1, 'monday', '08:00', '08:40', 'Mathematics', 'Room 3'],
    [2, 'tuesday', '09:00', '09:40', 'Integrated Science', 'Science Lab'],
  ]) {
    await upsertBySeedKey(SchoolTimetableEntry, {
      seedKey: `${scope}:timetable:${String(schoolClassId)}:${dayName}`,
      schoolClass: schoolClassId,
      dayOfWeek,
      startTime,
      endTime,
      subject,
      location,
      isDemo: true,
    });
  }
};

const ensureStudentSchoolRecords = async (students, instructor, schoolClass, scope) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - 1);
  for (const [index, student] of students.entries()) {
    const studentClass = student.class || schoolClass._id;
    if (!await SchoolAttendance.exists({ student: student._id, date })) {
      await upsertBySeedKey(SchoolAttendance, {
        seedKey: `${scope}:attendance:${String(student._id)}`,
        student: student._id,
        class: studentClass,
        date,
        status: index === 1 ? 'Late' : 'Present',
        recordedBy: instructor._id,
        isDemo: true,
      });
    }
    await upsertBySeedKey(SchoolFeePayment, {
      seedKey: `${scope}:fee:${String(student._id)}`,
      student: student._id,
      amountKes: 8000,
      term: 'Term 1 2026',
      reference: `SEED-${scope.slice(-6).toUpperCase()}-${String(index + 1).padStart(2, '0')}`,
      paidAt: new Date(),
      recordedBy: instructor._id,
      status: 'paid',
      method: 'manual',
      isDemo: true,
    });
    for (const result of [
      {
        seedKey: `${scope}:result:${String(student._id)}:mathematics`,
        student: student._id,
        class: studentClass,
        exam: 'Seeded Term 1 Assessment 2026',
        subject: 'Mathematics',
        marks: 78 + (index % 2) * 8,
      },
      {
        seedKey: `${scope}:result:${String(student._id)}:solar`,
        student: student._id,
        class: studentClass,
        exam: 'Seeded Term 1 Assessment 2026',
        subject: 'Integrated Science',
        marks: 82 - (index % 2) * 6,
      },
    ]) {
      if (!await SchoolResult.exists({
        student: student._id,
        exam: result.exam,
        subject: result.subject,
      })) {
        await upsertBySeedKey(SchoolResult, {
          ...result,
          maxMarks: 100,
          recordedBy: instructor._id,
          isDemo: true,
        });
      }
    }
    await ensureClassTimetable(studentClass, scope);
  }
};

const ensureInstructorSchoolData = async (instructor, schoolClass, students, scope) => {
  if (!students.some((student) => String(student.class) === String(schoolClass._id))) {
    const guest = await upsertBySeedKey(SchoolStudent, {
      seedKey: `${scope}:school-student:sample`,
      admissionNumber: `SAMPLE-${scope.slice(-6).toUpperCase()}`,
      firstName: 'Leah',
      lastName: 'Kamau',
      gender: 'Female',
      class: schoolClass._id,
      isDemo: true,
    });
    students.push(guest);
  }

  await ensureClassTimetable(schoolClass._id, scope);
  await ensureStudentSchoolRecords(students, instructor, schoolClass, scope);

  const reportName = `Seeded learner progress ${scope.slice(-6)}`;
  if (!await SchoolSavedReport.exists({ name: reportName, createdBy: instructor._id })) {
    await SchoolSavedReport.create({
      name: reportName,
      type: 'examination_performance',
      class: schoolClass._id,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      createdBy: instructor._id,
    });
  }
};

const ensureAnnouncements = async (instructor, scope) => {
  await upsertBySeedKey(Announcement, {
    seedKey: `${scope}:announcement:learners`,
    title: 'Welcome and learning support',
    body: 'Welcome to the course workspace. Review the published schedule and resources, submit your own assignment work by the due date, and use the discussion area to ask course-related questions.',
    audiences: ['students'],
    author: instructor._id,
  });
  await upsertBySeedKey(Announcement, {
    seedKey: `${scope}:announcement:staff`,
    title: 'Course workspace coordination',
    body: 'Course assignments, discussions, study sessions, and resources are available in the workspace. Check the course schedule before announcing any changes.',
    audiences: ['instructors', 'admins'],
    author: instructor._id,
  });
};

const ensureWorkbook = async (user, scope) => {
  const title = `Seeded learning overview (${scope.slice(-6)})`;
  let workbook = await Workbook.findOne({ ownerId: user._id, title });
  if (!workbook) {
    const sheetId = new mongoose.Types.ObjectId().toString();
    workbook = await Workbook.create({
      title,
      ownerId: user._id,
      collaborators: [{ userId: user._id, role: 'owner' }],
      sheets: [{ sheetId, name: 'Overview', index: 0 }],
      namedRanges: [],
    });
  }
  let sheet = workbook.sheets.find(({ name }) => name === 'Overview');
  if (!sheet) {
    sheet = { sheetId: new mongoose.Types.ObjectId().toString(), name: 'Overview', index: workbook.sheets.length };
    workbook.sheets.push(sheet);
    await workbook.save();
  }
  if (!await SheetData.exists({ workbookId: workbook._id, sheetId: sheet.sheetId })) {
    await SheetData.create({
      workbookId: workbook._id,
      sheetId: sheet.sheetId,
      cells: {
        'row:0:0': { v: 'Learning overview', f: '', s: {} },
        'row:1:0': { v: 'Account', f: '', s: {} },
        'row:1:1': { v: accountName(user), f: '', s: {} },
        'row:2:0': { v: 'Role', f: '', s: {} },
        'row:2:1': { v: user.role, f: '', s: {} },
        'row:3:0': { v: 'Next step', f: '', s: {} },
        'row:3:1': {
          v: user.role === 'student'
            ? 'Review upcoming assignments and schedule'
            : 'Review assignments, schedule, and learner progress',
          f: '',
          s: {},
        },
      },
      mergedCells: [],
      conditionalFormats: [],
      charts: [],
      pivotTables: [],
    });
  }
  return workbook;
};

const getExistingAccounts = async () => {
  const emails = Object.values(ACCOUNT_EMAILS);
  const users = await User.find({ email: { $in: emails.map((email) => email.toLowerCase()) } });
  const byEmail = new Map(users.map((user) => [String(user.email).toLowerCase(), user]));
  const missing = emails.filter((email) => !byEmail.has(email.toLowerCase()));
  if (missing.length) {
    throw new Error(`Create or verify these existing accounts before seeding: ${missing.join(', ')}`);
  }
  const accounts = Object.fromEntries(
    Object.entries(ACCOUNT_EMAILS).map(([key, email]) => [key, byEmail.get(email.toLowerCase())])
  );
  if (accounts.instructor.role !== 'instructor') {
    throw new Error(`${ACCOUNT_EMAILS.instructor} must already have the instructor role; no role was changed`);
  }
  if (accounts.student.role !== 'student') {
    throw new Error(`${ACCOUNT_EMAILS.student} must already have the student role; no role was changed`);
  }
  return accounts;
};

const validateSeedConfiguration = () => {
  if (process.env.SEED_ACCOUNT_WORKSPACE_DATA !== 'true') {
    throw new Error('Set SEED_ACCOUNT_WORKSPACE_DATA=true to explicitly enable account workspace seeding');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured');
};

const seedAccountWorkspaceData = async () => {
  validateSeedConfiguration();
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const accounts = await getExistingAccounts();
    const instructors = [accounts.instructor];
    if (accounts.additional.role === 'instructor') instructors.push(accounts.additional);
    const students = [accounts.student];
    if (accounts.additional.role === 'student') students.push(accounts.additional);
    const summary = { accounts: Object.values(accounts).map(({ email, role }) => ({ email, role })), courses: 0, assignments: 0, workbooks: 0 };

    for (const instructor of instructors) {
      const scope = seedScopeFor(String(instructor.email).toLowerCase());
      const schoolClass = await ensureSchoolClass(instructor, scope);
      const classStudents = [];
      for (const [index, student] of students.entries()) {
        const schoolStudent = await ensureSchoolStudent(student, schoolClass, scope, index);
        classStudents.push(schoolStudent);
      }

      const definitions = instructor._id.equals(accounts.instructor._id)
        ? courseContent
        : [courseContent[1]];
      for (const [index, definition] of definitions.entries()) {
        const course = await ensureCourse(instructor, definition, scope);
        summary.courses += 1;
        await ensureCourseWorkspace(course, instructor, students, definition, scope, index);
        summary.assignments += 1;
      }
      await ensureInstructorSchoolData(instructor, schoolClass, classStudents, scope);
      await ensureAnnouncements(instructor, scope);
    }

    for (const user of Object.values(accounts)) {
      await ensureWorkbook(user, seedScopeFor(String(user.email).toLowerCase()));
      summary.workbooks += 1;
    }
    return summary;
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
};

if (require.main === module) {
  seedAccountWorkspaceData()
    .then((summary) => console.log(`Account workspace seed complete: ${JSON.stringify(summary)}`))
    .catch((error) => {
      console.error(`Account workspace seeding failed: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = {
  ACCOUNT_EMAILS,
  getExistingAccounts,
  seedAccountWorkspaceData,
  seedScopeFor,
  validateSeedConfiguration,
};
