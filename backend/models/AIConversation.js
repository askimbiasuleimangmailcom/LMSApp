const mongoose = require('mongoose');

const aiConversationSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['student', 'instructor', 'admin', 'superadmin'],
      required: true,
    },
    action: {
      type: String,
      enum: [
        'tutor',
        'quiz',
        'summary',
        'recommendations',
        'instructor_draft',
        'timetable_draft',
        'admin_assistant',
        'platform_assistant',
      ],
      required: true,
    },
    provider: {
      type: String,
      enum: ['gemini', 'copilot', 'claude'],
      required: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null,
    },
    courseTitle: {
      type: String,
      default: '',
      maxlength: 150,
    },
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

aiConversationSchema.index({ owner: 1, role: 1, updatedAt: -1 });
aiConversationSchema.index({ role: 1, updatedAt: -1 });

module.exports = mongoose.model('AIConversation', aiConversationSchema);
