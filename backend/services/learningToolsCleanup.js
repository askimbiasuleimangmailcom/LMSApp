const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const CourseEvent = require('../models/CourseEvent');
const CourseResource = require('../models/CourseResource');
const DiscussionPost = require('../models/DiscussionPost');
const StudentPersonalTimetableEntry = require('../models/StudentPersonalTimetableEntry');
const { removeLearningFile } = require('./learningFileService');

const removeFiles = async (documents) => {
  await Promise.all(documents
    .map((document) => document.file?.storageKey)
    .filter(Boolean)
    .map((storageKey) => removeLearningFile(storageKey).catch((error) => {
      console.error(`Course workspace file cleanup failed: ${error.code || error.name}`);
    })));
};

const removeCourseLearningData = async (courseId) => {
  const [submissions, resources] = await Promise.all([
    AssignmentSubmission.find({ course: courseId }).select('file.storageKey').lean(),
    CourseResource.find({ course: courseId, type: 'file' }).select('file.storageKey').lean(),
  ]);
  const results = await Promise.all([
    Assignment.deleteMany({ course: courseId }),
    AssignmentSubmission.deleteMany({ course: courseId }),
    DiscussionPost.deleteMany({ course: courseId }),
    CourseEvent.deleteMany({ course: courseId }),
    CourseResource.deleteMany({ course: courseId }),
  ]);
  await removeFiles([...submissions, ...resources]);
  return results.reduce((count, result) => count + result.deletedCount, 0);
};

const removeStudentLearningData = async (studentId) => {
  const [submissions, posts] = await Promise.all([
    AssignmentSubmission.find({ student: studentId }).select('file.storageKey').lean(),
    DiscussionPost.find({ author: studentId }).select('_id').lean(),
  ]);
  const postIds = posts.map((post) => post._id);
  const [submissionResult, postResult, timetableResult] = await Promise.all([
    AssignmentSubmission.deleteMany({ student: studentId }),
    postIds.length
      ? DiscussionPost.deleteMany({ $or: [{ author: studentId }, { parent: { $in: postIds } }] })
      : Promise.resolve({ deletedCount: 0 }),
    StudentPersonalTimetableEntry.deleteMany({ student: studentId }),
  ]);
  await removeFiles(submissions);
  return {
    submissions: submissionResult.deletedCount,
    discussionPosts: postResult.deletedCount,
    personalTimetableEntries: timetableResult.deletedCount,
  };
};

module.exports = { removeCourseLearningData, removeStudentLearningData };
