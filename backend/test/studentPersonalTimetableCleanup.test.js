const test = require('node:test');
const assert = require('node:assert/strict');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const DiscussionPost = require('../models/DiscussionPost');
const StudentPersonalTimetableEntry = require('../models/StudentPersonalTimetableEntry');
const { removeStudentLearningData } = require('../services/learningToolsCleanup');

test('permanently deleting a student account also removes its private timetable', async (t) => {
  const originals = {
    submissionFind: AssignmentSubmission.find,
    submissionDeleteMany: AssignmentSubmission.deleteMany,
    discussionFind: DiscussionPost.find,
    discussionDeleteMany: DiscussionPost.deleteMany,
    timetableDeleteMany: StudentPersonalTimetableEntry.deleteMany,
  };
  const studentId = '2123456789abcdef01234567';
  let timetableFilter;
  AssignmentSubmission.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  AssignmentSubmission.deleteMany = async () => ({ deletedCount: 0 });
  DiscussionPost.find = () => ({
    select() { return this; },
    lean: async () => [],
  });
  DiscussionPost.deleteMany = async () => ({ deletedCount: 0 });
  StudentPersonalTimetableEntry.deleteMany = async (filter) => {
    timetableFilter = filter;
    return { deletedCount: 2 };
  };
  t.after(() => {
    AssignmentSubmission.find = originals.submissionFind;
    AssignmentSubmission.deleteMany = originals.submissionDeleteMany;
    DiscussionPost.find = originals.discussionFind;
    DiscussionPost.deleteMany = originals.discussionDeleteMany;
    StudentPersonalTimetableEntry.deleteMany = originals.timetableDeleteMany;
  });

  const result = await removeStudentLearningData(studentId);

  assert.deepEqual(timetableFilter, { student: studentId });
  assert.equal(result.personalTimetableEntries, 2);
});
