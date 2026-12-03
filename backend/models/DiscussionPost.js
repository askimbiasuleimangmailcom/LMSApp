const mongoose = require('mongoose');

const discussionPostSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DiscussionPost',
      default: null,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: { type: String, required: true, trim: true, maxlength: 5000 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

discussionPostSchema.index({ course: 1, createdAt: 1 });

module.exports = mongoose.model('DiscussionPost', discussionPostSchema);
