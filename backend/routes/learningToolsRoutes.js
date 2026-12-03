const express = require('express');
const {
  createAssignment,
  createDiscussionPost,
  createResource,
  createScheduleEvent,
  deleteDiscussionPost,
  deleteAssignment,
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
  updateAssignment,
  updateDiscussionPost,
  updateResource,
  updateScheduleEvent,
} = require('../controllers/learningToolsController');
const { protect, authorize } = require('../middleware/authMiddleware');
const learningFileUpload = require('../middleware/learningFileUpload');

const router = express.Router();
router.use(protect, authorize('student', 'instructor', 'admin'));
const workspaceManagerOnly = (req, res, next) => {
  if (!['instructor', 'admin', 'superadmin'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Only instructors and administrators can perform this action' });
  }
  return next();
};

router.get('/assignments', listAssignments);
router.post('/assignments', createAssignment);
router.patch('/assignments/:assignmentId', updateAssignment);
router.delete('/assignments/:assignmentId', deleteAssignment);
router.post('/assignments/:assignmentId/submissions', authorize('student'), learningFileUpload, submitAssignment);
router.patch('/submissions/:submissionId/grade', gradeSubmission);
router.get('/submissions/:submissionId/download', downloadSubmission);
router.get('/grades', listGrades);

router.get('/discussions', listDiscussionPosts);
router.post('/discussions', createDiscussionPost);
router.patch('/discussions/:postId', updateDiscussionPost);
router.delete('/discussions/:postId', deleteDiscussionPost);

router.get('/schedule', listSchedule);
router.post('/schedule', createScheduleEvent);
router.patch('/schedule/:eventId', updateScheduleEvent);
router.delete('/schedule/:eventId', deleteScheduleEvent);

router.get('/resources', listResources);
router.post('/resources', workspaceManagerOnly, learningFileUpload, createResource);
router.get('/resources/:resourceId/download', downloadResource);
router.patch('/resources/:resourceId', workspaceManagerOnly, learningFileUpload, updateResource);
router.delete('/resources/:resourceId', deleteResource);

module.exports = router;
