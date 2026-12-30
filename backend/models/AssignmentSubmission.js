const mongoose = require('mongoose');

const assignmentSubmissionSchema = new mongoose.Schema(
  {
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      required: true,
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    text: { type: String, trim: true, maxlength: 20000, default: '' },
    file: {
      storageKey: { type: String, default: '' },
      originalName: { type: String, default: '' },
    },
    points: { type: Number, min: 0, default: null },
    feedback: { type: String, trim: true, maxlength: 5000, default: '' },
    clientMutationId: { type: String, trim: true, maxlength: 36, default: undefined },
    requestFingerprint: { type: String, trim: true, maxlength: 64, default: undefined, select: false },
    gradedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    gradedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

assignmentSubmissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
assignmentSubmissionSchema.index(
  { student: 1, clientMutationId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMutationId: { $type: 'string' } },
    name: 'student_client_mutation_unique',
  }
);
assignmentSubmissionSchema.index({ course: 1, student: 1 });

module.exports = mongoose.model('AssignmentSubmission', assignmentSubmissionSchema);
