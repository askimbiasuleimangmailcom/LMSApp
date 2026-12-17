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
  },
  { timestamps: true }
);

announcementSchema.index({ audiences: 1, createdAt: -1 });

module.exports = mongoose.model('Announcement', announcementSchema);
