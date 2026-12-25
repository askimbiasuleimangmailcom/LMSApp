const mongoose = require('mongoose');

const courseEventSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    instructor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    location: { type: String, trim: true, maxlength: 250, default: '' },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

courseEventSchema.index({ course: 1, startsAt: 1 });
courseEventSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('CourseEvent', courseEventSchema);
