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
    coverImage: { type: String, trim: true, maxlength: 2048, default: '' },
    type: { type: String, enum: ['file', 'link'], required: true },
    url: { type: String, trim: true, default: '' },
    file: {
      storageKey: { type: String, default: '' },
      originalName: { type: String, default: '' },
      folderPath: { type: String, default: '' },
    },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

courseResourceSchema.index({ course: 1, createdAt: -1 });
courseResourceSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('CourseResource', courseResourceSchema);
