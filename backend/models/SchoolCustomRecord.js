const mongoose = require('mongoose');

const schoolCustomRecordSchema = new mongoose.Schema(
  {
    table: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolCustomTable', required: true, index: true },
    values: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    metadata: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

schoolCustomRecordSchema.index({ table: 1, createdAt: -1 });

module.exports = mongoose.model('SchoolCustomRecord', schoolCustomRecordSchema);
