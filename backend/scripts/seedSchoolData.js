require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const Course = require('../models/Course');
const CourseEvent = require('../models/CourseEvent');
const CourseResource = require('../models/CourseResource');
const DiscussionPost = require('../models/DiscussionPost');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const SchoolClass = require('../models/SchoolClass');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolTimetableEntry = require('../models/SchoolTimetableEntry');
const User = require('../models/User');

const FORMS = [
  { number: 1, termFeeKes: 24500 },
  { number: 2, termFeeKes: 26000 },
  { number: 3, termFeeKes: 27500 },
  { number: 4, termFeeKes: 29000 },
];
const FEMALE_FIRST_NAMES = [
  'Achieng', 'Amina', 'Amara', 'Atieno', 'Chebet', 'Faith', 'Imani', 'Joy',
  'Linet', 'Mercy', 'Mumbi', 'Naliaka', 'Njeri', 'Sharon', 'Wanjiku',
];
const MALE_FIRST_NAMES = [
  'Abdi', 'Brian', 'Daniel', 'Ethan', 'Hassan', 'Ian', 'Kamau', 'Kevin',
  'Kiptoo', 'Mark', 'Mwangi', 'Peter', 'Samson', 'Victor', 'Wycliffe',
];
const LAST_NAMES = [
  'Abdalla', 'Adhiambo', 'Barasa', 'Chege', 'Cheruiyot', 'Githinji',
  'Hassan', 'Kariuki', 'Kipchoge', 'Koech', 'Maina', 'Moraa', 'Mutua',
  'Njoroge', 'Nyambura', 'Obiero', 'Ochieng', 'Odhiambo', 'Oduor',
  'Okello', 'Onyango', 'Otieno', 'Wairimu', 'Wambui', 'Wanjala',
  'Were', 'Wekesa', 'Waweru', 'Wafula', 'Yusuf',
];
const PERIODS = [
  ['08:00', '08:40'],
  ['08:45', '09:25'],
  ['09:45', '10:25'],
  ['10:30', '11:10'],
  ['11:30', '12:10'],
  ['12:15', '12:55'],
  ['13:35', '14:15'],
];
const SUBJECTS_BY_FORM = {
  1: ['Mathematics', 'English', 'Biology', 'Geography', 'Kiswahili', 'Chemistry', 'History and Government', 'Agriculture'],
  2: ['Mathematics', 'English', 'Physics', 'Kiswahili', 'Chemistry', 'Geography', 'Business Studies', 'Biology'],
  3: ['Mathematics', 'English', 'Biology', 'Physics', 'Kiswahili', 'History and Government', 'Chemistry', 'Computer Studies'],
  4: ['Mathematics', 'English', 'Chemistry', 'Biology', 'Physics', 'Kiswahili', 'Geography', 'Business Studies'],
};
const SUBJECT_COURSES = [
  {
    key: 'mathematics',
    subject: 'Mathematics',
    description: 'A secondary-school mathematics course for Forms 1-4 covering number, algebra, geometry, measurement, statistics, and mathematical reasoning through worked examples and practice.',
    units: [
      ['Number, ratio, and approximation', 'Compare rational numbers, work with ratios and rates, use standard form, and choose a suitable degree of accuracy. Learners show each step and check whether an answer is reasonable in its original context.'],
      ['Algebra and equations', 'Translate everyday relationships into algebraic expressions, simplify and factorise, solve linear equations, and interpret the solution. Use substitution to verify results and distinguish an expression from an equation.'],
      ['Geometry, constructions, and scale', 'Apply angle facts, properties of triangles and quadrilaterals, scale drawings, and coordinate geometry. Explain why a construction or measurement is valid rather than relying only on a diagram.'],
      ['Statistics, probability, and interpretation', 'Organise data in frequency tables and appropriate graphs, calculate measures of centre and spread, and describe simple probability. Identify what a data set supports and what it cannot establish.'],
    ],
  },
  {
    key: 'english',
    subject: 'English Language',
    description: 'A secondary English course developing reading comprehension, grammar, academic vocabulary, speaking, listening, and clear writing for different audiences.',
    units: [
      ['Close reading and inference', 'Read informational and literary passages actively. Identify the main claim, supporting detail, tone, implied meaning, and the difference between evidence and opinion. Support interpretations with exact details from the passage.'],
      ['Grammar and sentence craft', 'Use parts of speech, clauses, punctuation, tense, agreement, and varied sentence structures accurately. Edit for meaning and flow, not only for surface errors.'],
      ['Paragraphs, essays, and reports', 'Plan a focused response, create a coherent paragraph sequence, use evidence, and revise for audience and purpose. Practice formal letters, reports, and short argumentative essays.'],
      ['Speaking, listening, and presentation', 'Prepare a short oral presentation with a clear purpose, organised points, and appropriate register. Listen actively, take useful notes, and respond constructively to questions.'],
    ],
  },
  {
    key: 'kiswahili',
    subject: 'Kiswahili',
    description: 'A secondary Kiswahili course strengthening comprehension, sarufi, msamiati, fasihi, mazungumzo, and insha through practical language activities.',
    units: [
      ['Ufahamu na matumizi ya lugha', 'Soma kifungu kwa makini, tambua hoja kuu na maelezo yanayoiunga mkono, kisha jibu maswali kwa sentensi kamili. Tumia muktadha kuelewa msamiati mpya.'],
      ['Sarufi na ujenzi wa sentensi', 'Chunguza ngeli, upatanisho wa kisarufi, nyakati, viwakilishi, na uakifishaji. Rekebisha sentensi kwa kuzingatia maana na matumizi sanifu.'],
      ['Insha na maandishi rasmi', 'Panga mawazo kabla ya kuandika, jenga aya zilizoungana, tumia mifano inayofaa, na kagua tahajia pamoja na mtiririko wa hoja. Linganisha lugha rasmi na isiyo rasmi.'],
      ['Fasihi, mazungumzo, na usikilizaji', 'Jadili dhamira, wahusika, mazingira, na matumizi ya lugha katika kifungu. Fanya mazungumzo yenye hoja na usikilize kwa makini kabla ya kujibu.'],
    ],
  },
  {
    key: 'biology',
    subject: 'Biology',
    description: 'A secondary biology course exploring living systems, cells, classification, nutrition, ecology, heredity, and scientific investigation with emphasis on observation and evidence.',
    units: [
      ['Cells and organisation', 'Use labelled diagrams to compare plant and animal cells, relate cell structures to their functions, and trace how cells form tissues, organs, and systems. Distinguish observation from inference in microscope work.'],
      ['Nutrition and transport in living things', 'Explain how organisms obtain and use nutrients, compare transport systems, and interpret simple experimental evidence. Connect structure and function without treating a simplified model as the whole organism.'],
      ['Ecology and the local environment', 'Study food chains, food webs, population relationships, and nutrient cycles. Design a safe field observation and record the conditions that may affect the findings.'],
      ['Inheritance and variation', 'Describe genes, chromosomes, inherited features, and variation at an introductory level. Use simple diagrams carefully and avoid predicting complex human traits from limited information.'],
    ],
  },
  {
    key: 'chemistry',
    subject: 'Chemistry',
    description: 'A secondary chemistry course introducing matter, particles, elements, compounds, mixtures, chemical equations, acids and bases, and safe laboratory investigation.',
    units: [
      ['Matter and particle theory', 'Classify solids, liquids, and gases using particle arrangements and motion. Explain changes of state and diffusion, and separate a model of particles from direct observation.'],
      ['Elements, compounds, and mixtures', 'Read simple chemical symbols and formulae, compare pure substances with mixtures, and select suitable separation methods based on physical properties.'],
      ['Reactions and conservation', 'Describe signs of chemical change, write and balance simple equations, and use conservation of mass to check whether a representation is complete.'],
      ['Acids, bases, and safe investigation', 'Use indicators to compare acidic, neutral, and alkaline solutions. Plan controlled tests, record observations, and follow school laboratory safety procedures.'],
    ],
  },
  {
    key: 'physics',
    subject: 'Physics',
    description: 'A secondary physics course applying measurement, motion, forces, energy, heat, waves, light, and electricity to practical situations and simple experiments.',
    units: [
      ['Measurement and scientific models', 'Choose suitable instruments and units, record precision honestly, and distinguish accuracy from precision. Use diagrams and models to communicate what is measured and what is assumed.'],
      ['Motion, forces, and pressure', 'Describe motion using distance, time, and speed; represent forces with labelled arrows; and connect balanced or unbalanced forces to changes in motion.'],
      ['Energy, heat, and waves', 'Compare energy stores and transfers, investigate heating safely, and describe basic wave properties. Use evidence from a measurement rather than an unsupported everyday explanation.'],
      ['Electricity and simple circuits', 'Represent a circuit with standard symbols, measure current and potential difference safely, and explain how changing a component affects a simple circuit.'],
    ],
  },
  {
    key: 'geography',
    subject: 'Geography',
    description: 'A secondary geography course developing map skills and understanding of weather, climate, landforms, settlement, resources, population, and sustainable development in Kenya and beyond.',
    units: [
      ['Map skills and spatial evidence', 'Use scale, direction, grid references, symbols, and contour patterns to interpret maps. Compare a map representation with the place it describes and note its limitations.'],
      ['Weather, climate, and water', 'Record weather observations, compare weather with climate, and explain basic water-cycle processes. Interpret a climate graph using its axes and units.'],
      ['Landforms, population, and settlement', 'Describe how physical conditions and human decisions shape settlement patterns. Use maps, tables, and field observations to support a concise explanation.'],
      ['Resources and sustainable choices', 'Examine how resources are used, who benefits, and what environmental pressures result. Compare possible responses and explain trade-offs using evidence.'],
    ],
  },
  {
    key: 'history-government',
    subject: 'History and Government',
    description: 'A secondary history and government course that builds source analysis, chronology, civic understanding, and evidence-based explanations of Kenyan and world history.',
    units: [
      ['Historical sources and chronology', 'Ask who produced a source, when, for whom, and for what purpose. Compare accounts, identify corroboration, and avoid treating one source as a complete record.'],
      ['Communities, trade, and change', 'Trace how environment, technology, migration, trade, and ideas influenced communities over time. Build a timeline that distinguishes sequence from cause.'],
      ['Kenya, governance, and citizenship', 'Explore civic institutions, constitutional principles, rights, responsibilities, and participation. Distinguish a general civic principle from a specific legal claim that needs verification.'],
      ['Evidence-based historical explanations', 'Develop a focused claim, select relevant evidence, consider alternative explanations, and explain uncertainty. Cite the source used and separate evidence from interpretation.'],
    ],
  },
];

const buildStudentsForForm = (formNumber, classId) => Array.from({ length: 30 }, (_, index) => {
  const isFemale = index % 2 === 0;
  const nameIndex = Math.floor(index / 2);
  const firstName = isFemale ? FEMALE_FIRST_NAMES[nameIndex] : MALE_FIRST_NAMES[nameIndex];
  const lastName = LAST_NAMES[(index + (formNumber - 1) * 7) % LAST_NAMES.length];
  const age = 13 + formNumber + (index % 2);
  const birthMonth = index % 12;

  return {
    seedKey: `vision-high-school:student:form-${formNumber}:${String(index + 1).padStart(3, '0')}`,
    admissionNumber: `VHS-F${formNumber}-${String(index + 1).padStart(3, '0')}`,
    firstName,
    lastName,
    gender: isFemale ? 'Female' : 'Male',
    dateOfBirth: new Date(Date.UTC(new Date().getFullYear() - age, birthMonth, 12 + (index % 16))),
    class: classId,
    isActive: true,
    isDemo: false,
  };
});

const buildTimetableEntries = (schoolClass) => {
  const formMatch = String(schoolClass.name).match(/^Form ([1-4])$/);
  if (!formMatch) throw new Error('Timetable generation requires a Form 1-4 class');
  const formNumber = Number(formMatch[1]);
  return Array.from({ length: 5 * PERIODS.length }, (_, index) => {
    const weekdayIndex = Math.floor(index / PERIODS.length);
    const periodIndex = index % PERIODS.length;
    const dayOfWeek = weekdayIndex + 1;
    const [startTime, endTime] = PERIODS[periodIndex];
    const subjects = SUBJECTS_BY_FORM[formNumber];

    return {
      seedKey: `vision-high-school:timetable:form-${formNumber}:day-${dayOfWeek}:period-${periodIndex + 1}`,
      schoolClass: schoolClass._id,
      dayOfWeek,
      startTime,
      endTime,
      subject: subjects[(weekdayIndex * 3 + periodIndex) % subjects.length],
      location: periodIndex === 2 ? 'Science laboratory' : 'Main classroom block',
      isDemo: false,
    };
  });
};

const makeLesson = (unitTitle, content, index) => ({
  title: unitTitle,
  content,
  duration: 35 + (index % 3) * 5,
  order: index,
  chapterTitle: 'Knowledge, application, and reflection',
  subchapterTitle: 'Core ideas and guided practice',
  objectives: [
    `Explain the main ideas in ${unitTitle.toLowerCase()}.`,
    'Apply the concept to a suitable secondary-school example.',
    'Support a conclusion with a clear method or evidence.',
  ],
  keyTakeaways: [
    'Show the reasoning used, not only the final answer.',
    'Check units, assumptions, and evidence before drawing a conclusion.',
  ],
});

const upsertBySeedKey = async (Model, record) => {
  await Model.updateOne(
    { seedKey: record.seedKey },
    { $setOnInsert: record },
    { upsert: true, runValidators: true },
  );
};

const seedCourse = async (definition, owner) => {
  const seedKey = `vision-high-school:course:${definition.key}`;
  const title = `Forms 1-4 ${definition.subject}`;
  const seededCourse = await Course.findOne({ seedKey });
  if (seededCourse) return { course: seededCourse, isSeeded: true };

  const titleCollision = await Course.findOne({ title });
  if (titleCollision) return { course: titleCollision, isSeeded: false };

  const course = await Course.create({
    seedKey,
    title,
    description: definition.description,
    instructor: owner._id,
    accessType: 'free',
    priceKes: 0,
    status: 'published',
    lessons: definition.units.map(([title, content], index) => makeLesson(title, content, index)),
  });
  return { course, isSeeded: true };
};

const seedCourseWorkspace = async (course, definition, year) => {
  const ownerId = course.instructor?._id || course.instructor;
  const dateOffset = definition.index % 7;
  const eventStart = new Date(Date.now() + (10 + dateOffset) * 86400000);
  eventStart.setHours(14, 0, 0, 0);
  const dueAt = new Date(eventStart.getTime() + 7 * 86400000);
  const assignmentKey = `vision-high-school:assignment:${definition.key}:term-${year}`;
  await upsertBySeedKey(Assignment, {
    seedKey: assignmentKey,
    course: course._id,
    instructor: ownerId,
    title: `${definition.subject} applied learning task`,
    instructions: `Complete the ${definition.subject.toLowerCase()} task using the methods from the course lessons. Show your working or evidence, label diagrams and units where appropriate, and explain how you checked your answer. Submit your own work for instructor feedback.`,
    dueAt,
    maxPoints: 50,
  });
  await upsertBySeedKey(CourseEvent, {
    seedKey: `vision-high-school:event:${definition.key}:term-${year}`,
    course: course._id,
    instructor: ownerId,
    title: `${definition.subject} revision clinic`,
    description: `A guided revision session for Forms 1-4 covering key ${definition.subject.toLowerCase()} concepts, worked examples, and learner questions.`,
    startsAt: eventStart,
    endsAt: new Date(eventStart.getTime() + 60 * 60000),
    location: 'Learning resource centre',
  });
  await upsertBySeedKey(CourseResource, {
    seedKey: `vision-high-school:resource:${definition.key}`,
    course: course._id,
    instructor: ownerId,
    title: `${definition.subject} study and revision guide`,
    description: 'Use this curriculum resource alongside the teacher-approved class notes and course lessons.',
    type: 'link',
    url: 'https://www.kicd.ac.ke/',
  });

  const discussionKey = `vision-high-school:discussion:${definition.key}`;
  const discussion = await DiscussionPost.findOne({ seedKey: discussionKey });
  if (!discussion) {
    await DiscussionPost.create({
      seedKey: discussionKey,
      course: course._id,
      author: ownerId,
      content: `Which idea in the current ${definition.subject.toLowerCase()} unit needs the clearest worked example? Explain where you get stuck and what you have tried so classmates can compare approaches.`,
    });
  }
};

const createAuditRecords = async (actor, records) => {
  if (!records.length) return;
  const existing = await SchoolAuditLog.find({
    $or: records.map(({ action, entityType, entityId }) => ({ action, entityType, entityId })),
  }).select('action entityType entityId').lean();
  const existingKeys = new Set(existing.map((record) => `${record.action}:${record.entityType}:${record.entityId}`));
  const missing = records.filter((record) => (
    !existingKeys.has(`${record.action}:${record.entityType}:${record.entityId}`)
  ));
  if (!missing.length) return;

  await SchoolAuditLog.insertMany(missing.map((record) => ({
    actorId: actor._id,
    actorName: actor.name,
    actorEmail: actor.email,
    ...record,
  })));
};

const removeLegacyPrimarySchoolSamples = async () => {
  const legacyClasses = await SchoolClass.find({
    isDemo: true,
    name: { $in: ['Demo Grade 1', 'Demo Grade 2', 'Demo Grade 3'] },
  }).select('_id name').lean();
  for (const schoolClass of legacyClasses) {
    const students = await SchoolStudent.find({ class: schoolClass._id }).select('_id isDemo user').lean();
    if (students.some((student) => !student.isDemo || student.user)) continue;
    const studentIds = students.map(({ _id }) => _id);
    const [realAttendance, realResults, realFees, realTimetable] = await Promise.all([
      SchoolAttendance.exists({ class: schoolClass._id, isDemo: { $ne: true } }),
      SchoolResult.exists({ class: schoolClass._id, isDemo: { $ne: true } }),
      SchoolFeePayment.exists({ student: { $in: studentIds }, isDemo: { $ne: true } }),
      SchoolTimetableEntry.exists({ schoolClass: schoolClass._id, isDemo: { $ne: true } }),
    ]);
    if (realAttendance || realResults || realFees || realTimetable) continue;

    await Promise.all([
      SchoolAttendance.deleteMany({ class: schoolClass._id, isDemo: true }),
      SchoolFeePayment.deleteMany({ student: { $in: studentIds }, isDemo: true }),
      SchoolResult.deleteMany({ class: schoolClass._id, isDemo: true }),
      SchoolTimetableEntry.deleteMany({ schoolClass: schoolClass._id, isDemo: true }),
      SchoolStudent.deleteMany({ _id: { $in: studentIds }, isDemo: true }),
      SchoolClass.deleteOne({ _id: schoolClass._id, isDemo: true }),
    ]);
  }
};

const getActors = async () => {
  const [instructors, administrator, superAdmin] = await Promise.all([
    User.find({ role: 'instructor', isActive: true })
      .select('_id name email').sort({ createdAt: 1 }).lean(),
    User.findOne({ role: 'admin', isActive: true }).select('_id name email').lean(),
    User.findOne({ role: 'superadmin', isActive: { $ne: false } }).select('_id name email').lean(),
  ]);
  const actor = administrator || superAdmin || instructors[0];
  const courseOwner = instructors[0] || superAdmin || administrator;
  if (!actor || !courseOwner) {
    throw new Error('Create an active Super Admin, Admin, or Instructor account before seeding high-school records.');
  }
  return { instructors, administrator, superAdmin, actor, courseOwner };
};

const ensureFormClasses = async (instructors, fallbackTeacherId) => {
  const classes = [];
  for (const [index, form] of FORMS.entries()) {
    const name = `Form ${form.number}`;
    const seedKey = `vision-high-school:class:form-${form.number}`;
    const existing = await SchoolClass.findOne({ seedKey });
    if (existing) {
      classes.push(existing);
      continue;
    }

    const nameCollision = await SchoolClass.findOne({ name }).select('+seedKey');
    if (nameCollision) {
      throw new Error(`A school class named "${name}" already exists. The seed stopped without changing that class.`);
    }

    const schoolClass = await SchoolClass.create({
      seedKey,
      name,
      grade: name,
      teacher: instructors[index % Math.max(instructors.length, 1)]?._id || fallbackTeacherId,
      capacity: 40,
      termFeeKes: form.termFeeKes,
      isDemo: false,
    });
    classes.push(schoolClass);
  }
  return classes;
};

const ensureStudents = async (classes) => {
  const records = [];
  for (const schoolClass of classes) {
    const formNumber = Number(String(schoolClass.name).replace('Form ', ''));
    const expected = buildStudentsForForm(formNumber, schoolClass._id);
    const admissions = expected.map(({ admissionNumber }) => admissionNumber);
    const collisions = await SchoolStudent.find({ admissionNumber: { $in: admissions } }).select('+seedKey').lean();
    const allowedKeys = new Set(expected.map(({ seedKey }) => seedKey));
    const conflict = collisions.find((student) => !allowedKeys.has(student.seedKey));
    if (conflict) {
      throw new Error(`Admission number ${conflict.admissionNumber} is already in use; the seed did not overwrite that student.`);
    }

    const operations = expected.map((record) => ({
      updateOne: {
        filter: { seedKey: record.seedKey },
        update: { $setOnInsert: record },
        upsert: true,
      },
    }));
    if (operations.length) await SchoolStudent.bulkWrite(operations, { ordered: true });
    const students = await SchoolStudent.find({ seedKey: { $in: expected.map(({ seedKey }) => seedKey) } })
      .select('+seedKey').lean();
    records.push(...students);
  }
  return records;
};

const ensureSchoolRecords = async ({ classes, students, actor, administrator, year }) => {
  const schoolActor = administrator || actor;
  const classById = new Map(classes.map((schoolClass) => [String(schoolClass._id), schoolClass]));
  const studentsByClass = new Map(classes.map((schoolClass) => [String(schoolClass._id), []]));
  students.forEach((student) => studentsByClass.get(String(student.class))?.push(student));

  const attendanceDate = new Date(Date.UTC(year, 5, 15));
  while (attendanceDate.getUTCDay() === 0 || attendanceDate.getUTCDay() === 6) {
    attendanceDate.setUTCDate(attendanceDate.getUTCDate() + 1);
  }
  const exam = `Term 2 End-of-Term Assessment ${year}`;
  const attendance = [];
  const fees = [];
  const results = [];

  for (const [classIndex, schoolClass] of classes.entries()) {
    const classStudents = studentsByClass.get(String(schoolClass._id)) || [];
    const recorder = schoolClass.teacher || schoolActor._id;
    classStudents.forEach((student, index) => {
      const attendanceStatus = index % 17 === 0 ? 'Absent' : index % 9 === 0 ? 'Late' : 'Present';
      attendance.push({
        seedKey: `vision-high-school:attendance:${student.seedKey}:${year}`,
        student: student._id,
        class: schoolClass._id,
        date: attendanceDate,
        status: attendanceStatus,
        recordedBy: recorder,
        isDemo: false,
      });

      if (index < 20) {
        fees.push({
          seedKey: `vision-high-school:fee:${student.seedKey}:${year}`,
          student: student._id,
          amountKes: 8000 + ((index * 1700 + classIndex * 900) % 12000),
          term: `Term 2 ${year}`,
          reference: `VHS-${year}-F${classIndex + 1}-${String(index + 1).padStart(3, '0')}`,
          paidAt: new Date(Date.UTC(year, 5, 16 + (index % 10))),
          recordedBy: schoolActor._id,
          isDemo: false,
        });
      }

      SUBJECT_COURSES.forEach((course, subjectIndex) => {
        results.push({
          seedKey: `vision-high-school:result:${student.seedKey}:${year}:${course.key}`,
          student: student._id,
          class: schoolClass._id,
          exam,
          subject: course.subject,
          marks: 48 + ((index * 7 + classIndex * 13 + subjectIndex * 11) % 48),
          maxMarks: 100,
          recordedBy: recorder,
          isDemo: false,
        });
      });
    });
  }

  const studentIds = students.map(({ _id }) => _id);
  const attendanceExisting = await SchoolAttendance.find({
    student: { $in: studentIds },
    date: attendanceDate,
  }).select('student').lean();
  const presentAttendance = new Set(attendanceExisting.map(({ student }) => String(student)));
  const missingAttendance = attendance.filter(({ student }) => !presentAttendance.has(String(student)));
  if (missingAttendance.length) await SchoolAttendance.insertMany(missingAttendance, { ordered: true });

  await upsertManyBySeedKey(SchoolFeePayment, fees);

  const existingResults = await SchoolResult.find({ student: { $in: studentIds }, exam })
    .select('student subject').lean();
  const existingResultKeys = new Set(existingResults.map(({ student, subject }) => `${student}:${subject}`));
  const missingResults = results.filter(({ student, subject }) => !existingResultKeys.has(`${student}:${subject}`));
  await upsertManyBySeedKey(SchoolResult, missingResults);

  const timetableEntries = classes.flatMap((schoolClass) => buildTimetableEntries(schoolClass));
  await upsertManyBySeedKey(SchoolTimetableEntry, timetableEntries);

  const auditRecords = [];
  classes.forEach((schoolClass) => {
    auditRecords.push({
      action: 'class.created',
      entityType: 'class',
      entityId: String(schoolClass._id),
      entityName: schoolClass.name,
      details: 'High-school form and class teacher setup.',
    });
    auditRecords.push({
      action: 'timetable.seeded',
      entityType: 'timetable',
      entityId: String(schoolClass._id),
      entityName: `${schoolClass.name} weekly timetable`,
      details: `${PERIODS.length * 5} weekly subject periods configured.`,
    });
  });
  students.forEach((student) => {
    const schoolClass = classById.get(String(student.class));
    auditRecords.push({
      action: 'student.created',
      entityType: 'student',
      entityId: String(student._id),
      entityName: `${student.firstName} ${student.lastName}`,
      details: `Registered in ${schoolClass?.name || 'a high-school form'}.`,
    });
  });
  await createAuditRecords(schoolActor, auditRecords);
  return {
    classes: classes.length,
    students: students.length,
    attendance: missingAttendance.length,
    fees: fees.length,
    results: missingResults.length,
    timetablePeriods: timetableEntries.length,
  };
};

const upsertManyBySeedKey = async (Model, records) => {
  if (!records.length) return;
  await Model.bulkWrite(records.map((record) => ({
    updateOne: {
      filter: { seedKey: record.seedKey },
      update: { $setOnInsert: record },
      upsert: true,
    },
  })), { ordered: true });
};

const seedHighSchoolCourses = async (courseOwner, year) => {
  const seededCourses = [];
  for (const [index, definition] of SUBJECT_COURSES.entries()) {
    const result = await seedCourse({ ...definition, index }, courseOwner);
    seededCourses.push(result.course);
    if (result.isSeeded) await seedCourseWorkspace(result.course, { ...definition, index }, year);
  }
  return seededCourses;
};

const seedAnnouncements = async (actor, year) => {
  const announcements = [
    {
      seedKey: `vision-high-school:announcement:term-${year}:assessment`,
      title: `Term 2 assessment and revision schedule`,
      body: `The Term 2 assessment period for ${year} follows the published school calendar. Form teachers will share subject-specific revision guidance and room details through the class timetable. Learners should follow the published schedule and raise timetable conflicts with their class teacher.`,
      audiences: ['students'],
      author: actor._id,
    },
    {
      seedKey: `vision-high-school:announcement:term-${year}:staff`,
      title: `Term 2 teaching and learner support`,
      body: 'Please use the course workspace to post lesson resources, assignment instructions, and revision support. Confirm class timetables with the assigned form teachers before announcing changes.',
      audiences: ['instructors', 'admins'],
      author: actor._id,
    },
  ];
  await upsertManyBySeedKey(Announcement, announcements);
}

const seedSchoolData = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const actors = await getActors();
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const year = now < new Date(Date.UTC(currentYear, 5, 25)) ? currentYear - 1 : currentYear;
    const formNames = FORMS.map(({ number }) => `Form ${number}`);
    const existingNames = await SchoolClass.find({ name: { $in: formNames } }).select('+seedKey').lean();
    const conflicts = existingNames.filter((schoolClass) => !String(schoolClass.seedKey || '').startsWith('vision-high-school:class:'));
    if (conflicts.length) {
      throw new Error(`Existing real classes already use ${conflicts.map(({ name }) => name).join(', ')}. No school records were changed.`);
    }

    const classes = await ensureFormClasses(actors.instructors, actors.actor._id);
    const students = await ensureStudents(classes);
    const schoolResults = await ensureSchoolRecords({
      classes,
      students,
      actor: actors.actor,
      administrator: actors.administrator || actors.superAdmin,
      year,
    });
    const courses = await seedHighSchoolCourses(actors.courseOwner, year);
    await seedAnnouncements(actors.administrator || actors.superAdmin || actors.actor, year);
    await removeLegacyPrimarySchoolSamples();

    console.log(
      `High-school seed complete: ${schoolResults.classes} forms, ${schoolResults.students} student records, ` +
      `${schoolResults.attendance} attendance records, ${schoolResults.fees} fee records, ` +
      `${schoolResults.results} result records, ${schoolResults.timetablePeriods} timetable periods, ` +
      `${courses.length} subject courses.`,
    );
    return { ...schoolResults, courses: courses.length };
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
};

if (require.main === module) {
  seedSchoolData().catch((error) => {
    console.error(`High-school data seeding failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  FORMS,
  PERIODS,
  SUBJECT_COURSES,
  buildStudentsForForm,
  buildTimetableEntries,
  seedSchoolData,
};
