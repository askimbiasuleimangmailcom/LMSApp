require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');
const SchoolClass = require('../models/SchoolClass');
const SchoolStudent = require('../models/SchoolStudent');

const demoAccounts = [
  {
    key: 'student',
    role: 'student',
    name: 'Amina Njeri',
    emailEnv: 'DEMO_STUDENT_EMAIL',
    passwordEnv: 'DEMO_STUDENT_PASSWORD',
    defaultEmail: 'student.demo@example.test',
    profile: {
      firstName: 'Amina',
      middleName: 'Wanjiku',
      lastName: 'Njeri',
      phoneNumber: '+254712345601',
      dateOfBirth: '2008-05-14',
      gender: 'female',
      nationality: 'Kenyan',
      address: 'Ngara Road',
      city: 'Nairobi',
      country: 'Kenya',
      timezone: 'Africa/Nairobi',
      preferredLanguage: 'English',
      bio: 'Form 3 learner interested in mathematics and renewable energy.',
      studentId: 'DEMO-STU-2026-01',
      admissionNumber: 'DEMO-STU-2026-01',
      program: 'Secondary Education',
      course: 'Science and Mathematics',
      semester: 'Term 1',
      batch: '2026',
      yearOfStudy: '3',
      guardianName: 'Grace Njeri',
      guardianRelationship: 'Parent',
      guardianPhone: '+254722345601',
      guardianEmail: 'grace.njeri@example.test',
      emergencyContactName: 'Peter Njeri',
      emergencyContactPhone: '+254733345601',
      emergencyContactRelationship: 'Uncle',
    },
  },
  {
    key: 'instructor',
    role: 'instructor',
    name: 'Daniel Otieno',
    emailEnv: 'DEMO_INSTRUCTOR_EMAIL',
    passwordEnv: 'DEMO_INSTRUCTOR_PASSWORD',
    defaultEmail: 'instructor.demo@example.test',
    profile: {
      firstName: 'Daniel',
      lastName: 'Otieno',
      phoneNumber: '+254712345602',
      dateOfBirth: '1987-09-22',
      gender: 'male',
      nationality: 'Kenyan',
      address: 'Kilimani',
      city: 'Nairobi',
      country: 'Kenya',
      timezone: 'Africa/Nairobi',
      preferredLanguage: 'English',
      bio: 'Science educator focused on practical, inclusive learning.',
      employeeId: 'DEMO-INS-2026-01',
      designation: 'Senior Instructor',
      department: 'Science and Mathematics',
      organizationName: 'LMS Demonstration School',
      officeLocation: 'Science Block, Room 12',
      officePhone: '+254202345602',
      specialization: 'Mathematics and Physics',
      highestQualification: 'Master of Education in STEM',
      certifications: ['Teacher Registration', 'Project-Based Learning'],
      yearsOfExperience: 12,
      subjects: ['Mathematics', 'Physics', 'Introduction to Solar Energy Systems'],
      teachingMode: 'hybrid',
      availabilitySchedule: 'Monday-Friday, 08:00-16:00 EAT',
      linkedinProfile: 'https://www.linkedin.com/in/daniel-otieno-demo',
      portfolioWebsite: 'https://example.test/educators/daniel-otieno',
    },
  },
  {
    key: 'subadmin',
    role: 'admin',
    name: 'Mercy Wambui',
    emailEnv: 'DEMO_SUBADMIN_EMAIL',
    passwordEnv: 'DEMO_SUBADMIN_PASSWORD',
    defaultEmail: 'subadmin.demo@example.test',
    profile: {
      firstName: 'Mercy',
      lastName: 'Wambui',
      phoneNumber: '+254712345603',
      dateOfBirth: '1982-02-11',
      gender: 'female',
      nationality: 'Kenyan',
      address: 'Westlands',
      city: 'Nairobi',
      country: 'Kenya',
      timezone: 'Africa/Nairobi',
      preferredLanguage: 'English',
      bio: 'School operations administrator supporting staff and learner services.',
      employeeId: 'DEMO-ADM-2026-01',
      designation: 'Sub Administrator',
      department: 'School Operations',
      organizationName: 'LMS Demonstration School',
      officeLocation: 'Administration Block',
      recoveryEmail: 'mercy.recovery@example.test',
      recoveryPhone: '+254722345603',
      institutionName: 'LMS Demonstration School',
      officePhone: '+254202345603',
      assignedCampus: 'Nairobi Main Campus',
      assignedBranch: 'Central Region',
      reportingManager: 'Platform Super Administrator',
    },
  },
  {
    key: 'superadmin',
    role: 'superadmin',
    name: 'Samuel Mwangi',
    emailEnv: 'DEMO_SUPERADMIN_EMAIL',
    passwordEnv: 'DEMO_SUPERADMIN_PASSWORD',
    defaultEmail: 'superadmin.demo@example.test',
    profile: {
      firstName: 'Samuel',
      lastName: 'Mwangi',
      phoneNumber: '+254712345604',
      dateOfBirth: '1979-07-08',
      gender: 'male',
      nationality: 'Kenyan',
      address: 'Karen',
      city: 'Nairobi',
      country: 'Kenya',
      timezone: 'Africa/Nairobi',
      preferredLanguage: 'English',
      bio: 'Platform administrator responsible for security, access, and service reliability.',
      employeeId: 'DEMO-ROOT-2026-01',
      designation: 'Platform Super Administrator',
      department: 'Platform Operations',
      organizationName: 'LMS Demonstration Platform',
      officeLocation: 'Platform Operations',
      recoveryEmail: 'samuel.recovery@example.test',
      recoveryPhone: '+254722345604',
      institutionName: 'LMS Demonstration Platform',
      officePhone: '+254202345604',
      assignedCampus: 'Platform-wide',
      assignedBranch: 'East Africa',
      reportingManager: 'Platform Governance Board',
    },
  },
];

const accountEmail = (account) => (process.env[account.emailEnv] || account.defaultEmail).trim().toLowerCase();

const validateDemoConfiguration = () => {
  if (process.env.SEED_DEMO_ACCOUNTS !== 'true') {
    throw new Error('Set SEED_DEMO_ACCOUNTS=true to explicitly enable demo-account seeding');
  }
  for (const account of demoAccounts) {
    const password = process.env[account.passwordEnv];
    if (typeof password !== 'string' || password.length < 12) {
      throw new Error(`${account.passwordEnv} must be set to a password with at least 12 characters`);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountEmail(account))) {
      throw new Error(`${account.emailEnv} must be a valid email address`);
    }
  }
};

const createDemoAccounts = async () => {
  validateDemoConfiguration();
  const accounts = {};
  const summary = { created: 0, existing: 0, linkedStudentRecordCreated: false, demoClassCreated: false };

  for (const account of demoAccounts) {
    const email = accountEmail(account);
    let user = await User.findOne({ email });
    if (user) {
      if (user.role !== account.role) {
        throw new Error(`${email} already exists with role ${user.role}; it was not changed`);
      }
      summary.existing += 1;
    } else {
      user = await User.create({
        name: account.name,
        email,
        password: process.env[account.passwordEnv],
        role: account.role,
        profile: account.profile,
        twoFactorSetupRequired: account.role !== 'student',
      });
      summary.created += 1;
    }
    accounts[account.key] = user;
  }

  const instructor = accounts.instructor;
  let schoolClass = await SchoolClass.findOne({ seedKey: 'demo-account-class-2026' }).select('+seedKey');
  if (!schoolClass) {
    schoolClass = await SchoolClass.create({
      name: 'Demo Form 3 Science',
      grade: 'Form 3',
      teacher: instructor._id,
      capacity: 35,
      termFeeKes: 25000,
      isDemo: true,
      seedKey: 'demo-account-class-2026',
    });
    summary.demoClassCreated = true;
  }

  const student = accounts.student;
  const admissionNumber = student.profile?.admissionNumber || 'DEMO-STU-2026-01';
  const linkedStudent = await SchoolStudent.findOne({
    $or: [{ user: student._id }, { admissionNumber }],
  });
  if (!linkedStudent) {
    await SchoolStudent.create({
      user: student._id,
      admissionNumber,
      firstName: student.profile?.firstName || 'Amina',
      lastName: student.profile?.lastName || 'Njeri',
      gender: 'Female',
      dateOfBirth: student.profile?.dateOfBirth || '2008-05-14',
      class: schoolClass._id,
      guardianName: student.profile?.guardianName || 'Grace Njeri',
      guardianPhone: student.profile?.guardianPhone || '+254722345601',
      address: student.profile?.address || 'Ngara Road',
      isDemo: true,
      seedKey: 'demo-account-student-2026',
    });
    summary.linkedStudentRecordCreated = true;
  }
  return summary;
};

const seedDemoAccounts = async () => {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured');
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log(`Seeding demo accounts in MongoDB: ${mongoose.connection.host}`);
    const result = await createDemoAccounts();
    console.log(
      `Demo account seed complete: ${result.created} created, ${result.existing} preserved, ` +
      `linked school student ${result.linkedStudentRecordCreated ? 'created' : 'preserved'}, ` +
      `demo class ${result.demoClassCreated ? 'created' : 'preserved'}.`
    );
    return result;
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
};

if (require.main === module) {
  seedDemoAccounts().catch((error) => {
    console.error(`Demo account seed failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { createDemoAccounts, seedDemoAccounts, validateDemoConfiguration };
