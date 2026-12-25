const SchoolBrandingSettings = require('../models/SchoolBrandingSettings');
const { recordSchoolAudit } = require('../services/schoolAuditService');
const { removeSchoolBrandLogo, storeSchoolBrandLogo } = require('../services/brandingAssetService');

const defaults = { primaryColor: '#1d4ed8', backgroundColor: '', textColor: '', logoUrl: '' };
const defaultFieldLabels = {
  organization: 'School',
  overview: 'Overview',
  students: 'Students',
  student: 'Student',
  teachers: 'Teachers',
  teacher: 'Teacher',
  classes: 'Classes',
  class: 'Class',
  className: 'Class name',
  grade: 'Grade',
  classTeacher: 'Class teacher',
  studentCapacity: 'Student capacity',
  termFee: 'Term fee (KES)',
  admissionNumber: 'Admission number',
  firstName: 'First name',
  lastName: 'Last name',
  gender: 'Gender',
  dateOfBirth: 'Date of birth',
  guardian: 'Parent / guardian',
  guardianContact: 'Guardian phone',
  address: 'Address',
  enrollmentStatus: 'Enrollment status',
  attendance: 'Attendance',
  attendanceDate: 'Attendance date',
  attendanceStatus: 'Attendance status',
  currentStatus: 'Current status',
  fees: 'Fees',
  feePayment: 'Fee payment',
  feePayments: 'Fee payments',
  amount: 'Amount (KES)',
  term: 'Term',
  paymentReference: 'Payment reference',
  paymentDate: 'Payment date',
  results: 'Results',
  examination: 'Examination',
  subject: 'Subject',
  marks: 'Marks scored',
  maximumMarks: 'Maximum marks',
  reports: 'Reports',
  users: 'Users & roles',
  enrollments: 'Enrollments',
  audit: 'Audit history',
  customTables: 'Custom tables',
};
const normalizeColor = (value, optional = false) => {
  if (optional && (value === '' || value === null)) return '';
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : null;
};
const fieldLabelObject = (value) => (
  value instanceof Map
    ? Object.fromEntries(value.entries())
    : value && typeof value === 'object' && !Array.isArray(value)
      ? value
      : {}
);
const getSettings = async () => {
  const settings = await SchoolBrandingSettings.findOne({ key: 'school' }).lean();
  return {
    primaryColor: settings?.primaryColor || defaults.primaryColor,
    backgroundColor: settings?.backgroundColor || '',
    textColor: settings?.textColor || '',
    logoUrl: settings?.logoUrl || '',
    fieldLabels: { ...defaultFieldLabels, ...fieldLabelObject(settings?.fieldLabels) },
  };
};

const getSchoolBranding = async (req, res, next) => {
  try {
    res.json(await getSettings());
  } catch (error) {
    next(error);
  }
};

const updateSchoolBranding = async (req, res, next) => {
  try {
    const body = req.body || {};
    const updates = {};
    if (Object.hasOwn(body, 'primaryColor')) {
      updates.primaryColor = normalizeColor(body.primaryColor);
      if (!updates.primaryColor) return res.status(400).json({ message: 'Primary color must be a six-digit hex color' });
    }
    for (const [field, label] of [['backgroundColor', 'Background'], ['textColor', 'Text']]) {
      if (!Object.hasOwn(body, field)) continue;
      updates[field] = normalizeColor(body[field], true);
      if (updates[field] === null) return res.status(400).json({ message: `${label} color must be a six-digit hex color or empty` });
    }
    if (Object.hasOwn(body, 'logoUrl')) {
      if (typeof body.logoUrl !== 'string' || body.logoUrl.length > 500) {
        return res.status(400).json({ message: 'Logo URL must be a valid URL or empty' });
      }
      if (body.logoUrl && !/^https?:\/\//i.test(body.logoUrl) && !body.logoUrl.startsWith('/uploads/school-branding/')) {
        return res.status(400).json({ message: 'Logo URL must use HTTPS or an uploaded asset path' });
      }
      updates.logoUrl = body.logoUrl;
    }
    if (Object.hasOwn(body, 'fieldLabels')) {
      if (!body.fieldLabels || typeof body.fieldLabels !== 'object' || Array.isArray(body.fieldLabels)) {
        return res.status(400).json({ message: 'Field labels must be an object of label names and values' });
      }
      const submittedLabels = {};
      for (const [key, value] of Object.entries(body.fieldLabels)) {
        if (!Object.hasOwn(defaultFieldLabels, key)) {
          return res.status(400).json({ message: `Unknown school field label: ${key}` });
        }
        if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
          return res.status(400).json({ message: 'Field labels must be 1 to 80 characters' });
        }
        submittedLabels[key] = value.trim();
      }
      const existing = await SchoolBrandingSettings.findOne({ key: 'school' }).lean();
      updates.fieldLabels = {
        ...defaultFieldLabels,
        ...fieldLabelObject(existing?.fieldLabels),
        ...submittedLabels,
      };
    }
    if (!Object.keys(updates).length) return res.status(400).json({ message: 'Provide at least one school branding setting' });

    const settings = await SchoolBrandingSettings.findOneAndUpdate(
      { key: 'school' },
      { $set: updates },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await recordSchoolAudit(
      req.user,
      Object.hasOwn(body, 'fieldLabels') ? 'terminology.updated' : 'branding.updated',
      Object.hasOwn(body, 'fieldLabels') ? 'terminology' : 'branding',
      settings._id,
      Object.hasOwn(body, 'fieldLabels') ? 'School terminology' : 'School branding',
    );
    res.json({
      primaryColor: settings.primaryColor,
      backgroundColor: settings.backgroundColor || '',
      textColor: settings.textColor || '',
      logoUrl: settings.logoUrl || '',
      fieldLabels: { ...defaultFieldLabels, ...fieldLabelObject(settings.fieldLabels) },
    });
  } catch (error) {
    next(error);
  }
};

const uploadSchoolLogo = async (req, res, next) => {
  let newLogoUrl = '';
  let settingsSaved = false;
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose a logo image to upload' });
    newLogoUrl = await storeSchoolBrandLogo(req.file);
    const previous = await SchoolBrandingSettings.findOne({ key: 'school' }).lean();
    const settings = await SchoolBrandingSettings.findOneAndUpdate(
      { key: 'school' },
      { $set: { logoUrl: newLogoUrl } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    settingsSaved = true;
    await recordSchoolAudit(req.user, 'branding.logo_updated', 'branding', settings._id, 'School logo');
    let warning = '';
    try {
      await removeSchoolBrandLogo(previous?.logoUrl);
    } catch (cleanupError) {
      warning = 'The new school logo is active, but the previous logo could not be removed.';
      console.error(`School branding logo cleanup failed: ${cleanupError.message}`);
    }
    res.json({ logoUrl: settings.logoUrl, warning });
  } catch (error) {
    if (newLogoUrl && !settingsSaved) {
      try {
        await removeSchoolBrandLogo(newLogoUrl);
      } catch (cleanupError) {
        console.error(`Uncommitted school logo cleanup failed: ${cleanupError.message}`);
      }
    }
    next(error);
  }
};

const removeSchoolLogo = async (req, res, next) => {
  try {
    const previous = await SchoolBrandingSettings.findOne({ key: 'school' }).lean();
    const settings = await SchoolBrandingSettings.findOneAndUpdate(
      { key: 'school' },
      { $set: { logoUrl: '' } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    if (previous?.logoUrl) {
      await recordSchoolAudit(req.user, 'branding.logo_removed', 'branding', settings._id, 'School logo');
      try {
        await removeSchoolBrandLogo(previous.logoUrl);
      } catch (cleanupError) {
        console.error(`School branding logo cleanup failed: ${cleanupError.message}`);
      }
    }
    res.json({
      ...defaults,
      primaryColor: settings.primaryColor,
      backgroundColor: settings.backgroundColor || '',
      textColor: settings.textColor || '',
      fieldLabels: { ...defaultFieldLabels, ...fieldLabelObject(settings.fieldLabels) },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getSchoolBranding, removeSchoolLogo, updateSchoolBranding, uploadSchoolLogo };
