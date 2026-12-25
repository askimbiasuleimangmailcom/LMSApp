const mongoose = require('mongoose');

const versionSnapshotSchema = new mongoose.Schema(
  {
    workbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workbook', required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    label: { type: String, trim: true, maxlength: 120, default: 'Saved snapshot' },
    snapshotData: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

versionSnapshotSchema.index({ workbookId: 1, createdAt: -1 });

module.exports = mongoose.model('VersionSnapshot', versionSnapshotSchema);
