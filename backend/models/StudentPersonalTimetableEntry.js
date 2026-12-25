const mongoose = require('mongoose');

const studentPersonalTimetableEntrySchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      select: false,
    },
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, trim: true, maxlength: 250, default: '' },
  },
  { timestamps: true }
);

studentPersonalTimetableEntrySchema.index({ student: 1, dayOfWeek: 1, startTime: 1 });

module.exports = mongoose.model('StudentPersonalTimetableEntry', studentPersonalTimetableEntrySchema);
