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
    clientMutationId: { type: String, trim: true, maxlength: 36, default: undefined },
    seedKey: { type: String, trim: true, maxlength: 120, default: undefined, select: false },
  },
  { timestamps: true }
);

discussionPostSchema.index({ course: 1, createdAt: 1 });
discussionPostSchema.index(
  { author: 1, clientMutationId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMutationId: { $type: 'string' } },
    name: 'author_client_mutation_unique',
  }
);
discussionPostSchema.index({ seedKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('DiscussionPost', discussionPostSchema);
