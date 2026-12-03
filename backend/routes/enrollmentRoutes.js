const express = require('express');
const {
  enrollInCourse,
  getMyCourses,
  getCourseStudents,
  markLessonComplete,
  getCourseProgress,
} = require('../controllers/enrollmentController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/', protect, authorize('student'), enrollInCourse);
router.get('/my-courses', protect, authorize('student'), getMyCourses);
router.get('/course/:courseId', protect, authorize('instructor'), getCourseStudents);
router.post('/course/:courseId/lessons/:lessonId/complete', protect, authorize('student'), markLessonComplete);
router.get('/course/:courseId/progress', protect, authorize('student'), getCourseProgress);

module.exports = router;
