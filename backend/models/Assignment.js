const mongoose = require('mongoose');

const assignmentSchema = new mongoose.Schema(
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
    instructions: { type: String, required: true, trim: true, maxlength: 250000 },
    dueAt: { type: Date, required: true },
    maxPoints: { type: Number, required: true, min: 1, max: 10000, default: 100 },
  },
  { timestamps: true }
);

assignmentSchema.index({ course: 1, dueAt: 1 });

module.exports = mongoose.model('Assignment', assignmentSchema);
