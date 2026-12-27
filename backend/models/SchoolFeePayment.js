const mongoose = require('mongoose');

const schoolFeePaymentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolStudent', required: true },
    amountKes: { type: Number, required: true, min: 1, max: 10000000 },
    term: { type: String, required: true, trim: true, maxlength: 40 },
    reference: { type: String, trim: true, maxlength: 80, default: '' },
    paidAt: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'cancelled', 'expired'],
      default: 'paid',
      required: true,
    },
    method: { type: String, enum: ['manual', 'stk_push', 'paybill'], default: 'manual' },
    mpesaReference: { type: String, trim: true, maxlength: 12, default: undefined },
    phoneNumber: { type: String, default: '' },
    checkoutRequestId: { type: String, default: undefined },
    merchantRequestId: { type: String, default: '' },
    receiptNumber: { type: String, default: undefined },
    expiresAt: { type: Date, default: null },
    failureReason: { type: String, default: '', maxlength: 250 },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolFeePaymentSchema.index({ student: 1, paidAt: -1 });
schoolFeePaymentSchema.index(
  { student: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
schoolFeePaymentSchema.index({ mpesaReference: 1 }, { unique: true, sparse: true });
schoolFeePaymentSchema.index({ checkoutRequestId: 1 }, { unique: true, sparse: true });
schoolFeePaymentSchema.index({ receiptNumber: 1 }, { unique: true, sparse: true });
schoolFeePaymentSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolFeePayment', schoolFeePaymentSchema);
