const mongoose = require('mongoose');

const announcementReadSchema = new mongoose.Schema(
  {
    announcement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Announcement',
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

announcementReadSchema.index({ announcement: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('AnnouncementRead', announcementReadSchema);
