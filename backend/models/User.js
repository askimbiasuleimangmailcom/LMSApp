const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const profileSchema = new mongoose.Schema(
  {
    firstName: { type: String, trim: true, maxlength: 80, default: '' },
    middleName: { type: String, trim: true, maxlength: 80, default: '' },
    lastName: { type: String, trim: true, maxlength: 80, default: '' },
    phoneNumber: { type: String, trim: true, maxlength: 24, default: '' },
    dateOfBirth: { type: Date, default: null },
    gender: {
      type: String,
      enum: ['', 'female', 'male', 'non-binary', 'other', 'prefer-not-to-say'],
      default: '',
    },
    nationality: { type: String, trim: true, maxlength: 80, default: '' },
    address: { type: String, trim: true, maxlength: 240, default: '' },
    city: { type: String, trim: true, maxlength: 100, default: '' },
    country: { type: String, trim: true, maxlength: 100, default: '' },
    timezone: { type: String, trim: true, maxlength: 80, default: '' },
    preferredLanguage: { type: String, trim: true, maxlength: 80, default: '' },
    bio: { type: String, trim: true, maxlength: 1000, default: '' },
    employeeId: { type: String, trim: true, maxlength: 80, default: '' },
    designation: { type: String, trim: true, maxlength: 100, default: '' },
    department: { type: String, trim: true, maxlength: 120, default: '' },
    organizationName: { type: String, trim: true, maxlength: 160, default: '' },
    officeLocation: { type: String, trim: true, maxlength: 160, default: '' },
    recoveryEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    recoveryPhone: { type: String, trim: true, maxlength: 24, default: '' },
    institutionName: { type: String, trim: true, maxlength: 160, default: '' },
    officePhone: { type: String, trim: true, maxlength: 24, default: '' },
    assignedCampus: { type: String, trim: true, maxlength: 120, default: '' },
    assignedBranch: { type: String, trim: true, maxlength: 120, default: '' },
    reportingManager: { type: String, trim: true, maxlength: 120, default: '' },
    specialization: { type: String, trim: true, maxlength: 160, default: '' },
    highestQualification: { type: String, trim: true, maxlength: 160, default: '' },
    certifications: { type: [String], default: [] },
    yearsOfExperience: { type: Number, min: 0, max: 70, default: null },
    linkedinProfile: { type: String, trim: true, maxlength: 240, default: '' },
    portfolioWebsite: { type: String, trim: true, maxlength: 240, default: '' },
    subjects: { type: [String], default: [] },
    teachingMode: {
      type: String,
      enum: ['', 'online', 'in_person', 'hybrid'],
      default: '',
    },
    availabilitySchedule: { type: String, trim: true, maxlength: 500, default: '' },
    studentId: { type: String, trim: true, maxlength: 80, default: '' },
    admissionNumber: { type: String, trim: true, maxlength: 80, default: '' },
    program: { type: String, trim: true, maxlength: 160, default: '' },
    course: { type: String, trim: true, maxlength: 160, default: '' },
    semester: { type: String, trim: true, maxlength: 80, default: '' },
    batch: { type: String, trim: true, maxlength: 80, default: '' },
    yearOfStudy: { type: String, trim: true, maxlength: 40, default: '' },
    guardianName: { type: String, trim: true, maxlength: 160, default: '' },
    guardianRelationship: { type: String, trim: true, maxlength: 80, default: '' },
    guardianPhone: { type: String, trim: true, maxlength: 24, default: '' },
    guardianEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: '' },
    emergencyContactName: { type: String, trim: true, maxlength: 160, default: '' },
    emergencyContactPhone: { type: String, trim: true, maxlength: 24, default: '' },
    emergencyContactRelationship: { type: String, trim: true, maxlength: 80, default: '' },
  },
  { _id: false }
);

const permissionOverrideSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    allowed: { type: Boolean, required: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must contain at least 2 characters'],
      maxlength: [242, 'Name cannot exceed 242 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must contain at least 8 characters'],
      select: false,
    },
    role: {
      type: String,
      enum: ['student', 'instructor', 'admin', 'superadmin'],
      default: 'student',
    },
    permissionOverrides: {
      type: [permissionOverrideSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    twoFactorMethods: {
      type: [String],
      enum: ['totp', 'email'],
      default: [],
    },
    twoFactorSetupRequired: {
      type: Boolean,
      default: false,
    },
    twoFactorTotpSecret: {
      type: String,
      default: '',
      select: false,
    },
    twoFactorPendingTotpSecret: {
      type: String,
      default: '',
      select: false,
    },
    twoFactorLastTotpStep: {
      type: Number,
      default: 0,
      select: false,
    },
    twoFactorEmailCodeHash: {
      type: String,
      default: '',
      select: false,
    },
    twoFactorEmailCodeExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    twoFactorEmailCodePurpose: {
      type: String,
      enum: ['setup', 'login', 'remove', 'passwordless_login', 'recovery', null],
      default: null,
      select: false,
    },
    twoFactorEmailCodeAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    twoFactorEmailLastSentAt: {
      type: Date,
      default: null,
      select: false,
    },
    twoFactorChallengeId: {
      type: String,
      default: '',
      select: false,
    },
    twoFactorChallengeAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    twoFactorChallengePurpose: {
      type: String,
      enum: ['login', 'setup', 'email_login', null],
      default: null,
      select: false,
    },
    twoFactorChallengeExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    avatar: {
      type: String,
      default: '',
      trim: true,
    },
    brandColor: {
      type: String,
      default: '',
      trim: true,
      match: [/^$|^#[0-9a-fA-F]{6}$/, 'Brand color must be a six-digit hex color'],
    },
    brandBackgroundColor: {
      type: String,
      default: '',
      trim: true,
      match: [/^$|^#[0-9a-fA-F]{6}$/, 'Account background color must be a six-digit hex color'],
    },
    brandTextColor: {
      type: String,
      default: '',
      trim: true,
      match: [/^$|^#[0-9a-fA-F]{6}$/, 'Account text color must be a six-digit hex color'],
    },
    profile: {
      type: profileSchema,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, isActive: 1 });

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
