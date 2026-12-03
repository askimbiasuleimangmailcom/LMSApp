const commonFields = [
  'firstName',
  'middleName',
  'lastName',
  'phoneNumber',
  'dateOfBirth',
  'gender',
  'nationality',
  'address',
  'city',
  'country',
  'timezone',
  'preferredLanguage',
  'bio',
];

const roleFields = {
  superadmin: [
    'employeeId', 'designation', 'department', 'organizationName', 'officeLocation',
    'recoveryEmail', 'recoveryPhone',
  ],
  admin: [
    'employeeId', 'institutionName', 'department', 'designation', 'officePhone',
    'assignedCampus', 'assignedBranch', 'reportingManager',
  ],
  instructor: [
    'employeeId', 'department', 'specialization', 'designation', 'highestQualification',
    'certifications', 'yearsOfExperience', 'linkedinProfile', 'portfolioWebsite',
    'subjects', 'teachingMode', 'availabilitySchedule',
  ],
  student: [
    'studentId', 'admissionNumber', 'department', 'program', 'course', 'semester',
    'batch', 'yearOfStudy', 'guardianName', 'guardianRelationship', 'guardianPhone',
    'guardianEmail', 'emergencyContactName', 'emergencyContactPhone',
    'emergencyContactRelationship',
  ],
};

const arrayFields = new Set(['certifications', 'subjects']);
const phoneFields = new Set([
  'phoneNumber', 'recoveryPhone', 'officePhone', 'guardianPhone', 'emergencyContactPhone',
]);
const emailFields = new Set(['recoveryEmail', 'guardianEmail']);
const urlFields = new Set(['linkedinProfile', 'portfolioWebsite']);
const textLimits = {
  firstName: 80,
  middleName: 80,
  lastName: 80,
  phoneNumber: 24,
  nationality: 80,
  address: 240,
  city: 100,
  country: 100,
  timezone: 80,
  preferredLanguage: 80,
  bio: 1000,
  employeeId: 80,
  designation: 100,
  department: 120,
  organizationName: 160,
  officeLocation: 160,
  institutionName: 160,
  officePhone: 24,
  assignedCampus: 120,
  assignedBranch: 120,
  reportingManager: 120,
  specialization: 160,
  highestQualification: 160,
  linkedinProfile: 240,
  portfolioWebsite: 240,
  teachingMode: 40,
  availabilitySchedule: 500,
  studentId: 80,
  admissionNumber: 80,
  program: 160,
  course: 160,
  semester: 80,
  batch: 80,
  yearOfStudy: 40,
  guardianName: 160,
  guardianRelationship: 80,
  guardianPhone: 24,
  guardianEmail: 254,
  emergencyContactName: 160,
  emergencyContactPhone: 24,
  emergencyContactRelationship: 80,
  recoveryEmail: 254,
  recoveryPhone: 24,
};

const getAllowedProfileFields = (role) => [
  ...commonFields,
  ...(roleFields[role] || []),
];

const validationError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const normalizeArray = (field, value) => {
  const items = Array.isArray(value)
    ? value
    : typeof value === 'string' ? value.split(/[,\n]/) : null;
  if (!items || items.length > 50 || items.some((item) => typeof item !== 'string')) {
    throw validationError(`${field} must be a list of up to 50 text values`);
  }
  return items.map((item) => item.trim()).filter(Boolean).map((item) => {
    if (item.length > 120) throw validationError(`Each ${field} entry must be 120 characters or less`);
    return item;
  });
};

const normalizeProfile = (input, role) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw validationError('Profile information must be an object');
  }

  const allowed = new Set(getAllowedProfileFields(role));
  const unknown = Object.keys(input).find((field) => !allowed.has(field));
  if (unknown) throw validationError(`The ${unknown} profile field is not available for this role`);

  const profile = {};
  for (const [field, rawValue] of Object.entries(input)) {
    if (arrayFields.has(field)) {
      profile[field] = normalizeArray(field, rawValue);
      continue;
    }

    if (field === 'yearsOfExperience') {
      if (rawValue === '' || rawValue === null) {
        profile[field] = null;
        continue;
      }
      const years = Number(rawValue);
      if (!Number.isInteger(years) || years < 0 || years > 70) {
        throw validationError('Years of experience must be a whole number between 0 and 70');
      }
      profile[field] = years;
      continue;
    }

    if (field === 'dateOfBirth') {
      if (!rawValue) {
        profile[field] = null;
        continue;
      }
      const date = new Date(rawValue);
      if (Number.isNaN(date.getTime()) || date > new Date()) {
        throw validationError('Enter a valid date of birth that is not in the future');
      }
      profile[field] = date;
      continue;
    }

    if (typeof rawValue !== 'string') {
      throw validationError(`${field} must be text`);
    }
    const value = rawValue.trim();
    if (value.length > (textLimits[field] || 160)) {
      throw validationError(`${field} exceeds the maximum length`);
    }
    if (phoneFields.has(field) && value) {
      const phone = value.replace(/[\s().-]/g, '');
      if (!/^\+?\d{7,15}$/.test(phone)) {
        throw validationError(`${field} must be a valid phone number`);
      }
    }
    if (emailFields.has(field) && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      throw validationError(`${field} must be a valid email address`);
    }
    if (urlFields.has(field) && value) {
      let url;
      try {
        url = new URL(value);
      } catch {
        throw validationError(`${field} must be a valid web URL`);
      }
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw validationError(`${field} must use HTTP or HTTPS`);
      }
    }
    profile[field] = value;
  }
  return profile;
};

const selectProfileForRole = (profile, role) => {
  const source = profile && typeof profile.toObject === 'function' ? profile.toObject() : profile || {};
  return Object.fromEntries(
    getAllowedProfileFields(role)
      .filter((field) => Object.prototype.hasOwnProperty.call(source, field))
      .map((field) => [field, source[field]])
  );
};

module.exports = {
  commonFields,
  getAllowedProfileFields,
  normalizeProfile,
  roleFields,
  selectProfileForRole,
};
