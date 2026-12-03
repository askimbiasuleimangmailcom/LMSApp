const express = require('express');
const {
  createAssignment,
  createDiscussionPost,
  createResource,
  createScheduleEvent,
  deleteDiscussionPost,
  deleteResource,
  deleteScheduleEvent,
  downloadResource,
  downloadSubmission,
  gradeSubmission,
  listAssignments,
  listDiscussionPosts,
  listGrades,
  listResources,
  listSchedule,
  submitAssignment,
} = require('../controllers/learningToolsController');
const { protect, authorize } = require('../middleware/authMiddleware');
const learningFileUpload = require('../middleware/learningFileUpload');

const router = express.Router();
router.use(protect, authorize('student', 'instructor', 'admin'));

router.get('/assignments', listAssignments);
router.post('/assignments', createAssignment);
router.post('/assignments/:assignmentId/submissions', learningFileUpload, submitAssignment);
router.patch('/submissions/:submissionId/grade', gradeSubmission);
router.get('/submissions/:submissionId/download', downloadSubmission);
router.get('/grades', listGrades);

router.get('/discussions', listDiscussionPosts);
router.post('/discussions', createDiscussionPost);
router.delete('/discussions/:postId', deleteDiscussionPost);

router.get('/schedule', listSchedule);
router.post('/schedule', createScheduleEvent);
router.delete('/schedule/:eventId', deleteScheduleEvent);

router.get('/resources', listResources);
router.post('/resources', learningFileUpload, createResource);
router.get('/resources/:resourceId/download', downloadResource);
router.delete('/resources/:resourceId', deleteResource);

module.exports = router;
