const mongoose = require('mongoose');

const schoolAttendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolStudent', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', required: true },
    date: { type: Date, required: true },
    status: { type: String, enum: ['Present', 'Absent', 'Late'], required: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolAttendanceSchema.index({ student: 1, date: 1 }, { unique: true });
schoolAttendanceSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolAttendance', schoolAttendanceSchema);
