const express = require('express');
const {
  enrollInCourse,
  getMyCourses,
  getCourseStudents,
  markLessonComplete,
  getCourseProgress,
} = require('../controllers/enrollmentController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/', protect, authorize('student'), requirePermission('enrollments.create'), enrollInCourse);
router.get('/my-courses', protect, authorize('student'), requirePermission('enrollments.mine.read'), getMyCourses);
router.get('/course/:courseId', protect, authorize('instructor'), requirePermission('enrollments.course.read'), getCourseStudents);
router.post('/course/:courseId/lessons/:lessonId/complete', protect, authorize('student'), requirePermission('learning.progress.complete'), markLessonComplete);
router.get('/course/:courseId/progress', protect, authorize('student'), requirePermission('learning.progress.read'), getCourseProgress);

module.exports = router;
