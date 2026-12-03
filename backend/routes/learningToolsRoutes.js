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
const instructorOnly = (req, res, next) => {
  if (req.user.role !== 'instructor') {
    return res.status(403).json({ message: 'Only course instructors can perform this action' });
  }
  return next();
};

router.get('/assignments', listAssignments);
router.post('/assignments', instructorOnly, createAssignment);
router.post('/assignments/:assignmentId/submissions', authorize('student'), learningFileUpload, submitAssignment);
router.patch('/submissions/:submissionId/grade', instructorOnly, gradeSubmission);
router.get('/submissions/:submissionId/download', downloadSubmission);
router.get('/grades', listGrades);

router.get('/discussions', listDiscussionPosts);
router.post('/discussions', createDiscussionPost);
router.delete('/discussions/:postId', instructorOnly, deleteDiscussionPost);

router.get('/schedule', listSchedule);
router.post('/schedule', instructorOnly, createScheduleEvent);
router.delete('/schedule/:eventId', instructorOnly, deleteScheduleEvent);

router.get('/resources', listResources);
router.post('/resources', instructorOnly, learningFileUpload, createResource);
router.get('/resources/:resourceId/download', downloadResource);
router.delete('/resources/:resourceId', instructorOnly, deleteResource);

module.exports = router;
