const mongoose = require('mongoose');

const collaboratorSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['owner', 'editor', 'viewer'], required: true },
  },
  { _id: false }
);

const sheetSchema = new mongoose.Schema(
  {
    sheetId: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    index: { type: Number, required: true, min: 0 },
    color: { type: String, default: '#217346', match: /^#[0-9a-fA-F]{6}$/ },
    isHidden: { type: Boolean, default: false },
    isProtected: { type: Boolean, default: false },
  },
  { _id: false }
);

const namedRangeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    sheetId: { type: String, required: true },
    range: { type: String, required: true, maxlength: 100 },
  },
  { _id: true }
);

const workbookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    collaborators: { type: [collaboratorSchema], default: [] },
    sheets: { type: [sheetSchema], default: [] },
    namedRanges: { type: [namedRangeSchema], default: [] },
  },
  { timestamps: true }
);

workbookSchema.index({ ownerId: 1, title: 1 });

module.exports = mongoose.model('Workbook', workbookSchema);
