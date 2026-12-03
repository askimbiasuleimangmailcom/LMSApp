const mongoose = require('mongoose');

const enrollmentSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
    },
    accessType: {
      type: String,
      enum: ['free', 'one_time', 'subscription'],
      default: 'free',
    },
    accessExpiresAt: {
      type: Date,
      default: null,
    },
    appliedPaymentIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
    }],
    enrolledAt: {
      type: Date,
      default: Date.now,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    completedLessons: [{
      type: mongoose.Schema.Types.ObjectId,
    }],
  },
  { timestamps: true }
);

enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });
enrollmentSchema.index({ course: 1 });

module.exports = mongoose.model('Enrollment', enrollmentSchema);
