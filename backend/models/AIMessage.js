const mongoose = require('mongoose');

const aiMessageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AIConversation',
      required: true,
    },
    prompt: {
      type: String,
      required: true,
      maxlength: 10000,
    },
    response: {
      type: String,
      required: true,
      maxlength: 30000,
    },
    provider: {
      type: String,
      enum: ['gemini', 'copilot', 'claude'],
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

aiMessageSchema.index({ conversation: 1, createdAt: -1 });

module.exports = mongoose.model('AIMessage', aiMessageSchema);
