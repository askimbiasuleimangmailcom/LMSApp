const mongoose = require('mongoose');

const schoolCustomColumnSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, match: /^[a-z][a-zA-Z0-9_]{0,39}$/ },
    label: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: ['text', 'number', 'date', 'boolean'], required: true, default: 'text' },
    required: { type: Boolean, default: false },
    width: { type: Number, min: 70, max: 500, default: undefined },
  },
  { _id: true }
);

const schoolCustomTableSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    columns: { type: [schoolCustomColumnSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    color: { type: String, default: '#217346', match: /^#[0-9a-fA-F]{6}$/ },
    isHidden: { type: Boolean, default: false },
    isProtected: { type: Boolean, default: false },
    index: { type: Number, default: 0, min: 0 },
    columnWidths: { type: Map, of: Number, default: undefined },
    rowHeights: { type: Map, of: Number, default: undefined },
  },
  { timestamps: true }
);

schoolCustomTableSchema.index({ name: 1 }, { unique: true });

module.exports = mongoose.model('SchoolCustomTable', schoolCustomTableSchema);
