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
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const learningFileUpload = require('../middleware/learningFileUpload');
const learningResourceUpload = require('../middleware/learningResourceUpload');

const router = express.Router();
router.use(protect, authorize('student', 'instructor', 'admin'));
const workspaceManagerOnly = (req, res, next) => {
  if (!['instructor', 'admin', 'superadmin'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Only instructors and administrators can perform this action' });
  }
  return next();
};

router.get('/assignments', requirePermission('learning.assignments.read'), listAssignments);
router.post('/assignments', requirePermission('learning.assignments.create'), createAssignment);
router.patch('/assignments/:assignmentId', requirePermission('learning.assignments.update'), updateAssignment);
router.delete('/assignments/:assignmentId', requirePermission('learning.assignments.delete'), deleteAssignment);
router.post('/assignments/:assignmentId/submissions', authorize('student'), requirePermission('learning.assignments.submit'), learningFileUpload, submitAssignment);
router.patch('/submissions/:submissionId/grade', requirePermission('learning.submissions.grade'), gradeSubmission);
router.get('/submissions/:submissionId/download', requirePermission('learning.submissions.download'), downloadSubmission);
router.get('/grades', requirePermission('learning.grades.read'), listGrades);

router.get('/discussions', requirePermission('learning.discussions.read'), listDiscussionPosts);
router.post('/discussions', requirePermission('learning.discussions.create'), createDiscussionPost);
router.patch('/discussions/:postId', requirePermission('learning.discussions.update'), updateDiscussionPost);
router.delete('/discussions/:postId', requirePermission('learning.discussions.delete'), deleteDiscussionPost);

router.get('/schedule', requirePermission('learning.schedule.read'), listSchedule);
router.post('/schedule', requirePermission('learning.schedule.create'), createScheduleEvent);
router.patch('/schedule/:eventId', requirePermission('learning.schedule.update'), updateScheduleEvent);
router.delete('/schedule/:eventId', requirePermission('learning.schedule.delete'), deleteScheduleEvent);

router.get('/resources', requirePermission('learning.resources.read'), listResources);
router.post('/resources', workspaceManagerOnly, requirePermission('learning.resources.create'), learningResourceUpload, createResource);
router.get('/resources/:resourceId/download', requirePermission('learning.resources.download'), downloadResource);
router.patch('/resources/:resourceId', workspaceManagerOnly, requirePermission('learning.resources.update'), learningFileUpload, updateResource);
router.delete('/resources/:resourceId', requirePermission('learning.resources.delete'), deleteResource);

module.exports = router;
