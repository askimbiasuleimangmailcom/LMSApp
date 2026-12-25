const mongoose = require('mongoose');

const brandingSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global',
      immutable: true,
    },
    primaryColor: {
      type: String,
      required: true,
      default: '#3558c9',
      match: /^#[0-9a-fA-F]{6}$/,
    },
    backgroundColor: {
      type: String,
      default: '',
      match: /^$|^#[0-9a-fA-F]{6}$/,
    },
    textColor: {
      type: String,
      default: '',
      match: /^$|^#[0-9a-fA-F]{6}$/,
    },
    schoolName: { type: String, default: 'LMS', trim: true, maxlength: 100 },
    schoolAddress: { type: String, default: '', trim: true, maxlength: 240 },
    contactEmail: { type: String, default: '', trim: true, maxlength: 254 },
    contactPhone: { type: String, default: '', trim: true, maxlength: 40 },
    landingEyebrow: { type: String, default: 'Learn without limits', trim: true, maxlength: 80 },
    landingTitle: { type: String, default: 'Build skills that move your career forward.', trim: true, maxlength: 180 },
    landingDescription: { type: String, default: 'Explore practical courses, learn from expert instructors, and track your progress-all in one focused learning workspace.', trim: true, maxlength: 500 },
    landingImageUrl: { type: String, default: '', trim: true, maxlength: 500 },
    logoUrl: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BrandingSettings', brandingSettingsSchema);
