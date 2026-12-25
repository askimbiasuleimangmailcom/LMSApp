require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const SchoolClass = require('../models/SchoolClass');
const SchoolStudent = require('../models/SchoolStudent');
const SchoolAttendance = require('../models/SchoolAttendance');
const SchoolFeePayment = require('../models/SchoolFeePayment');
const SchoolResult = require('../models/SchoolResult');
const User = require('../models/User');

const seedSchoolData = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  if (await SchoolClass.exists({ isDemo: true })) {
    console.log('Sample school data already exists; real school records were left unchanged.');
    return;
  }

  const teacher = await User.findOne({ role: 'instructor', isActive: true }).select('_id').lean();
  const administrator = await User.findOne({ role: { $in: ['admin', 'superadmin'] }, isActive: true }).select('_id').lean();
  const recorder = teacher?._id || administrator?._id;
  if (!recorder) throw new Error('Create an active school administrator or instructor account before seeding sample records.');

  const year = new Date().getFullYear();
  const classes = await SchoolClass.create([
    { name: 'Demo Grade 1', grade: 'Lower primary', teacher: teacher?._id || null, capacity: 35, termFeeKes: 8500, isDemo: true },
    { name: 'Demo Grade 2', grade: 'Lower primary', teacher: teacher?._id || null, capacity: 35, termFeeKes: 9000, isDemo: true },
    { name: 'Demo Grade 3', grade: 'Lower primary', teacher: teacher?._id || null, capacity: 35, termFeeKes: 9500, isDemo: true },
  ]);
  const students = await SchoolStudent.create([
    { admissionNumber: `DEMO-${year}-001`, firstName: 'Amina', lastName: 'Otieno', gender: 'Female', class: classes[0]._id, guardianName: 'Grace Otieno', isDemo: true },
    { admissionNumber: `DEMO-${year}-002`, firstName: 'Brian', lastName: 'Kamau', gender: 'Male', class: classes[0]._id, guardianName: 'Peter Kamau', isDemo: true },
    { admissionNumber: `DEMO-${year}-003`, firstName: 'Wanjiku', lastName: 'Njeri', gender: 'Female', class: classes[1]._id, guardianName: 'Mary Njeri', isDemo: true },
    { admissionNumber: `DEMO-${year}-004`, firstName: 'David', lastName: 'Mwangi', gender: 'Male', class: classes[2]._id, guardianName: 'Anne Mwangi', isDemo: true },
  ]);

  const nairobiDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const attendanceDate = new Date(`${nairobiDate}T00:00:00.000Z`);
  await SchoolAttendance.create([
    { student: students[0]._id, class: classes[0]._id, date: attendanceDate, status: 'Present', recordedBy: recorder, isDemo: true },
    { student: students[1]._id, class: classes[0]._id, date: attendanceDate, status: 'Late', recordedBy: recorder, isDemo: true },
    { student: students[2]._id, class: classes[1]._id, date: attendanceDate, status: 'Absent', recordedBy: recorder, isDemo: true },
  ]);
  await SchoolFeePayment.create([
    { student: students[0]._id, amountKes: 5000, term: `Term 1 ${year}`, reference: 'DEMO-001', recordedBy: recorder, isDemo: true },
    { student: students[1]._id, amountKes: 9000, term: `Term 1 ${year}`, reference: 'DEMO-002', recordedBy: recorder, isDemo: true },
  ]);
  await SchoolResult.create([
    { student: students[0]._id, class: classes[0]._id, exam: 'Term 1 Assessment', subject: 'Mathematics', marks: 82, maxMarks: 100, recordedBy: recorder, isDemo: true },
    { student: students[1]._id, class: classes[0]._id, exam: 'Term 1 Assessment', subject: 'English', marks: 76, maxMarks: 100, recordedBy: recorder, isDemo: true },
  ]);

  console.log('Demo school data added. New records can be added alongside the demo records.');
};

if (require.main === module) {
  seedSchoolData()
    .catch((error) => {
      console.error(`School sample data seeding failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect();
    });
}

module.exports = { seedSchoolData };
