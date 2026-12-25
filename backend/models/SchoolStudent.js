const mongoose = require('mongoose');

const schoolStudentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    admissionNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    gender: { type: String, enum: ['Female', 'Male', 'Other'], required: true },
    dateOfBirth: { type: Date, default: null },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', required: true },
    guardianName: { type: String, trim: true, maxlength: 120, default: '' },
    guardianPhone: { type: String, trim: true, maxlength: 24, default: '' },
    address: { type: String, trim: true, maxlength: 240, default: '' },
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolStudentSchema.index({ admissionNumber: 1 }, { unique: true });
schoolStudentSchema.index({ class: 1, isActive: 1 });
schoolStudentSchema.index(
  { user: 1 },
  { unique: true, sparse: true }
);
schoolStudentSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolStudent', schoolStudentSchema);
