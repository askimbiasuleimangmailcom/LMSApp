const express = require('express');
const {
  listUsers,
  getDashboardMetrics,
  updateUserRole,
  bulkUpdateUserRoles,
  updateUserStatus,
  deleteUser,
  resetUserTwoFactor,
  listCourses,
  updateCourse,
  deleteCourse,
  listEnrollments,
  createEnrollment,
  deleteEnrollment,
  listAuditLogs,
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin'));
router.get('/metrics', getDashboardMetrics);
router.get('/users', listUsers);
router.patch('/users/bulk-role', bulkUpdateUserRoles);
router.patch('/users/:userId/role', updateUserRole);
router.patch('/users/:userId/status', updateUserStatus);
router.delete('/users/:userId', deleteUser);
router.post('/users/:userId/two-factor/reset', resetUserTwoFactor);
router.get('/courses', listCourses);
router.patch('/courses/:courseId', updateCourse);
router.delete('/courses/:courseId', deleteCourse);
router.get('/enrollments', listEnrollments);
router.post('/enrollments', createEnrollment);
router.delete('/enrollments/:enrollmentId', deleteEnrollment);
router.get('/audit-logs', listAuditLogs);

module.exports = router;
