const mongoose = require('mongoose');

const schoolBrandingSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'school', immutable: true },
    primaryColor: { type: String, required: true, default: '#1d4ed8', match: /^#[0-9a-fA-F]{6}$/ },
    backgroundColor: { type: String, default: '', match: /^$|^#[0-9a-fA-F]{6}$/ },
    textColor: { type: String, default: '', match: /^$|^#[0-9a-fA-F]{6}$/ },
    logoUrl: { type: String, default: '', trim: true, maxlength: 500 },
    fieldLabels: { type: Map, of: String, default: undefined },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SchoolBrandingSettings', schoolBrandingSettingsSchema);
