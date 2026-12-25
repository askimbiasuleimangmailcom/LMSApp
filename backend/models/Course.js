const mongoose = require('mongoose');

const lessonSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    videoUrl: {
      type: String,
      default: '',
      trim: true,
    },
    content: {
      type: String,
      default: '',
      trim: true,
    },
    duration: {
      type: Number,
      default: 0,
      min: 0,
    },
    order: {
      type: Number,
      default: 0,
      min: 0,
    },
    chapterTitle: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    subchapterTitle: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    objectives: {
      type: [String],
      default: [],
    },
    keyTakeaways: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

const courseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Course title is required'],
      trim: true,
      minlength: 3,
      maxlength: 150,
    },
    description: {
      type: String,
      required: [true, 'Course description is required'],
      trim: true,
      minlength: 10,
      maxlength: 150000,
    },
    thumbnail: {
      type: String,
      default: '',
      trim: true,
    },
    thumbnailOrientation: {
      type: String,
      enum: ['auto', 'portrait', 'landscape'],
      default: 'auto',
    },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
    instructor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['published', 'archived'],
      default: 'published',
    },
    accessType: {
      type: String,
      enum: ['free', 'one_time', 'subscription'],
      default: 'free',
    },
    priceKes: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Course price must be a whole number of Kenyan shillings',
      },
    },
    subscriptionDays: {
      type: Number,
      default: 30,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Subscription term must be a whole number of days',
      },
    },
    lessons: [lessonSchema],
  },
  { timestamps: true }
);

courseSchema.index({ title: 'text', description: 'text' });
courseSchema.index({ instructor: 1, createdAt: -1 });
courseSchema.index({ status: 1, createdAt: -1 });
courseSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Course', courseSchema);
