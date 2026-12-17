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
    logoUrl: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BrandingSettings', brandingSettingsSchema);
