const mongoose = require('mongoose');

const tableViewSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tableKey: { type: String, required: true, trim: true, maxlength: 120, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

tableViewSchema.index({ user: 1, tableKey: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('TableView', tableViewSchema);
