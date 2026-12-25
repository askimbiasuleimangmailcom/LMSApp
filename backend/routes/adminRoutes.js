const express = require('express');
const {
  listUsers,
  getDashboardMetrics,
  createUser,
  updateUserDetails,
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
  updateEnrollment,
  deleteEnrollment,
  listAuditLogs,
} = require('../controllers/adminController');
const {
  getRolePermissionSettings,
  saveRolePermissionSettings,
  getAccountPermissionSettings,
  saveAccountPermissionSettings,
} = require('../controllers/permissionController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');

const router = express.Router();
const superAdminOnly = (req, res, next) => {
  if (req.user?.role === 'superadmin') return next();
  return res.status(403).json({ message: 'Only a Super Admin can manage shared LMS accounts' });
};

router.use(protect, authorize('admin'));
router.get('/permissions', getRolePermissionSettings);
router.patch('/permissions/roles/:role', saveRolePermissionSettings);
router.get('/users/:userId/permissions', getAccountPermissionSettings);
router.patch('/users/:userId/permissions', saveAccountPermissionSettings);
router.get('/metrics', requirePermission('admin.metrics.read'), getDashboardMetrics);
router.get('/users', requirePermission('admin.users.read'), listUsers);
router.post('/users', superAdminOnly, createUser);
router.patch('/users/:userId', superAdminOnly, updateUserDetails);
router.patch('/users/bulk-role', requirePermission('admin.users.roles.update'), bulkUpdateUserRoles);
router.patch('/users/:userId/role', requirePermission('admin.users.roles.update'), updateUserRole);
router.patch('/users/:userId/status', updateUserStatus);
router.delete('/users/:userId', deleteUser);
router.post('/users/:userId/two-factor/reset', resetUserTwoFactor);
router.get('/courses', listCourses);
router.patch('/courses/:courseId', updateCourse);
router.delete('/courses/:courseId', deleteCourse);
router.get('/enrollments', listEnrollments);
router.post('/enrollments', createEnrollment);
router.patch('/enrollments/:enrollmentId', updateEnrollment);
router.delete('/enrollments/:enrollmentId', deleteEnrollment);
router.get('/audit-logs', listAuditLogs);

module.exports = router;
