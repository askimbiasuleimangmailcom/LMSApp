const mongoose = require('mongoose');

const courseResourceSchema = new mongoose.Schema(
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
    description: { type: String, trim: true, maxlength: 100000, default: '' },
    type: { type: String, enum: ['file', 'link'], required: true },
    url: { type: String, trim: true, default: '' },
    file: {
      storageKey: { type: String, default: '' },
      originalName: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

courseResourceSchema.index({ course: 1, createdAt: -1 });

module.exports = mongoose.model('CourseResource', courseResourceSchema);
