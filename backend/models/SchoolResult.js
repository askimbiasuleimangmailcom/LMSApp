const mongoose = require('mongoose');

const schoolResultSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolStudent', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', required: true },
    exam: { type: String, required: true, trim: true, maxlength: 80 },
    subject: { type: String, required: true, trim: true, maxlength: 80 },
    marks: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 1, default: 100 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolResultSchema.index({ student: 1, exam: 1, subject: 1 }, { unique: true });
schoolResultSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolResult', schoolResultSchema);
