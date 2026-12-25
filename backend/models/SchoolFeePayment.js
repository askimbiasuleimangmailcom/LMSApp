const mongoose = require('mongoose');

const schoolFeePaymentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolStudent', required: true },
    amountKes: { type: Number, required: true, min: 1, max: 10000000 },
    term: { type: String, required: true, trim: true, maxlength: 40 },
    reference: { type: String, trim: true, maxlength: 80, default: '' },
    paidAt: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isDemo: { type: Boolean, default: false },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

schoolFeePaymentSchema.index({ student: 1, paidAt: -1 });
schoolFeePaymentSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('SchoolFeePayment', schoolFeePaymentSchema);
