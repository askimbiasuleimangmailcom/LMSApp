const express = require('express');
const {
  uploadCourseThumbnail,
  getCourseMedia,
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
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const courseThumbnailUpload = require('../middleware/courseThumbnailUpload');

const router = express.Router();

router.get('/media/:mediaId', getCourseMedia);
router.post('/thumbnail', protect, authorize('instructor'), requirePermission('courses.thumbnail.upload'), courseThumbnailUpload, uploadCourseThumbnail);

router.route('/')
  .get(protect, authorize('student', 'instructor'), requirePermission('courses.list'), getAllCourses)
  .post(protect, authorize('instructor'), requirePermission('courses.create'), createCourse);

router.route('/:id')
  .get(protect, authorize('student', 'instructor'), requirePermission('courses.view'), getCourseById)
  .put(protect, authorize('instructor'), requirePermission('courses.update'), updateCourse)
  .delete(protect, authorize('instructor'), requirePermission('courses.delete'), deleteCourse);

router.post('/:courseId/lessons', protect, authorize('instructor'), requirePermission('courses.lessons.create'), addLesson);
router.put('/:courseId/lessons/:lessonId', protect, authorize('instructor'), requirePermission('courses.lessons.update'), editLesson);
router.delete('/:courseId/lessons/:lessonId', protect, authorize('instructor'), requirePermission('courses.lessons.delete'), deleteLesson);
router.patch('/:courseId/lessons/reorder', protect, authorize('instructor'), requirePermission('courses.lessons.reorder'), reorderLessons);

module.exports = router;
