const express = require('express');
const {
  createCourse,
  getAllCourses,
  getCourseById,
  updateCourse,
  deleteCourse,
  addLesson,
  editLesson,
  deleteLesson,
  reorderLessons,
} = require('../controllers/courseController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

router.route('/')
  .get(protect, authorize('student', 'instructor'), getAllCourses)
  .post(protect, authorize('instructor'), createCourse);

router.route('/:id')
  .get(protect, authorize('student', 'instructor'), getCourseById)
  .put(protect, authorize('instructor'), updateCourse)
  .delete(protect, authorize('instructor'), deleteCourse);

router.post('/:courseId/lessons', protect, authorize('instructor'), addLesson);
router.put('/:courseId/lessons/:lessonId', protect, authorize('instructor'), editLesson);
router.delete('/:courseId/lessons/:lessonId', protect, authorize('instructor'), deleteLesson);
router.patch('/:courseId/lessons/reorder', protect, authorize('instructor'), reorderLessons);

module.exports = router;
