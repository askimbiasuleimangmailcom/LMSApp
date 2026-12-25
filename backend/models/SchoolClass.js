const mongoose = require('mongoose');

const schoolClassSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    grade: { type: String, trim: true, maxlength: 40, default: '' },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    capacity: { type: Number, min: 1, max: 500, default: 40 },
    termFeeKes: { type: Number, min: 0, max: 10000000, default: 0 },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolClassSchema.index({ name: 1 }, { unique: true });
schoolClassSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolClass', schoolClassSchema);
