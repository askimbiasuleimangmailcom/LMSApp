const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    audiences: {
      type: [{
        type: String,
        enum: ['all', 'students', 'instructors', 'admins'],
      }],
      required: true,
      validate: {
        validator: (audiences) => audiences.length > 0,
        message: 'Choose at least one announcement audience',
      },
    },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

announcementSchema.index({ audiences: 1, createdAt: -1 });
announcementSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Announcement', announcementSchema);
