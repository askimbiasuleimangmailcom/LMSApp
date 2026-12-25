const mongoose = require('mongoose');

const schoolTimetableEntrySchema = new mongoose.Schema(
  {
    schoolClass: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SchoolClass',
      required: true,
      index: true,
    },
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, trim: true, maxlength: 250, default: '' },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolTimetableEntrySchema.index({ schoolClass: 1, dayOfWeek: 1, startTime: 1 });
schoolTimetableEntrySchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolTimetableEntry', schoolTimetableEntrySchema);
