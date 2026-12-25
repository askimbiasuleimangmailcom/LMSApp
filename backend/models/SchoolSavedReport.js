const mongoose = require('mongoose');

const schoolSavedReportSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    type: {
      type: String,
      enum: ['enrollment', 'attendance', 'fee_collection', 'outstanding_balances', 'examination_performance'],
      required: true,
    },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SchoolSavedReport', schoolSavedReportSchema);
