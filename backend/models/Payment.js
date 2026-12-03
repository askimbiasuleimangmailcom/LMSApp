const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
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
    items: [{
      course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true,
      },
      courseTitle: {
        type: String,
        required: true,
        maxlength: 150,
      },
      accessType: {
        type: String,
        enum: ['one_time', 'subscription'],
        required: true,
      },
      subscriptionDays: {
        type: Number,
        default: null,
        min: 1,
      },
      amountKes: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isInteger,
      },
    }],
    lockedCourseIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
    }],
    courseTitle: {
      type: String,
      required: true,
      maxlength: 150,
    },
    accessType: {
      type: String,
      enum: ['one_time', 'subscription'],
      required: true,
    },
    subscriptionDays: {
      type: Number,
      default: null,
      min: 1,
    },
    method: {
      type: String,
      enum: ['stk_push', 'paybill'],
      required: true,
    },
    reference: {
      type: String,
      required: true,
      unique: true,
      maxlength: 12,
    },
    amountKes: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
    },
    phoneNumber: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'cancelled', 'expired'],
      default: 'pending',
      required: true,
    },
    checkoutRequestId: {
      type: String,
      default: undefined,
    },
    merchantRequestId: {
      type: String,
      default: '',
    },
    receiptNumber: {
      type: String,
      default: undefined,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    accessGrantedAt: {
      type: Date,
      default: null,
    },
    accessExpiresAt: {
      type: Date,
      default: null,
    },
    failureReason: {
      type: String,
      default: '',
      maxlength: 250,
    },
  },
  { timestamps: true }
);

paymentSchema.index({ student: 1, course: 1, createdAt: -1 });
paymentSchema.index(
  { student: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
paymentSchema.index(
  { student: 1, lockedCourseIds: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: 'pending',
      lockedCourseIds: { $exists: true },
    },
  }
);
paymentSchema.index({ checkoutRequestId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ receiptNumber: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Payment', paymentSchema);
