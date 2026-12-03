const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');
const hasCourseAccess = require('../utils/courseAccess');

const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(id);

const enrollInCourse = async (req, res, next) => {
  try {
    const { courseId } = req.body;

    if (!isValidId(courseId)) {
      return res.status(400).json({ message: 'A valid course ID is required' });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }
    if (course.status === 'archived') {
      return res.status(400).json({ message: 'This course is archived and no longer accepts enrollments' });
    }
    if (course.accessType !== 'free') {
      return res.status(402).json({ message: 'Payment is required before enrolling in this course' });
    }

    if (course.instructor.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot enroll in your own course' });
    }

    const existing = await Enrollment.findOne({
      student: req.user._id,
      course: courseId,
    });

    if (existing) {
      return res.status(409).json({ message: 'You are already enrolled in this course' });
    }

    const enrollment = await Enrollment.create({
      student: req.user._id,
      course: courseId,
      progress: 0,
    });

    await enrollment.populate({
      path: 'course',
      populate: { path: 'instructor', select: 'name email avatar' },
    });

    res.status(201).json({ enrollment });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'You are already enrolled in this course' });
    }
    next(error);
  }
};

const getMyCourses = async (req, res, next) => {
  try {
    const enrollments = await Enrollment.find({ student: req.user._id })
      .populate({
        path: 'course',
        populate: { path: 'instructor', select: 'name email avatar' },
      })
      .sort({ enrolledAt: -1 });

    const result = enrollments.map((enrollment) => {
      const hasAccess = hasCourseAccess(enrollment, enrollment.course);
      if (enrollment.course && !hasAccess) {
        enrollment.course.lessons = [];
      }
      return { ...enrollment.toObject(), hasAccess };
    });

    res.status(200).json({ enrollments: result });
  } catch (error) {
    next(error);
  }
};

const getCourseStudents = async (req, res, next) => {
  try {
    const { courseId } = req.params;

    if (!isValidId(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findById(courseId).select('instructor title');
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if (course.instructor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only view students for your own course' });
    }

    const enrollments = await Enrollment.find({ course: courseId })
      .populate('student', 'name email avatar role')
      .sort({ enrolledAt: -1 });

    res.status(200).json({ course, enrollments });
  } catch (error) {
    next(error);
  }
};

const markLessonComplete = async (req, res, next) => {
  try {
    const { courseId, lessonId } = req.params;

    if (!isValidId(courseId) || !isValidId(lessonId)) {
      return res.status(400).json({ message: 'Invalid course or lesson ID' });
    }

    const course = await Course.findById(courseId).select('status accessType lessons');
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    const lesson = course.lessons.id(lessonId);
    if (!lesson) {
      return res.status(404).json({ message: 'Lesson not found' });
    }

    const enrollment = await Enrollment.findOne({
      student: req.user._id,
      course: courseId,
    });

    if (!enrollment) {
      return res.status(403).json({ message: 'You must be enrolled to complete lessons' });
    }
    if (!hasCourseAccess(enrollment, course)) {
      return res.status(403).json({ message: 'Payment is required or your subscription has expired' });
    }

    if (!enrollment.completedLessons.some((id) => id.toString() === lessonId)) {
      enrollment.completedLessons.push(lesson._id);
    }

    const validLessonIds = new Set(course.lessons.map((item) => item._id.toString()));
    const validCompletedLessons = enrollment.completedLessons.filter((id) =>
      validLessonIds.has(id.toString())
    );
    enrollment.completedLessons = validCompletedLessons;

    const lessonCount = course.lessons.length;
    enrollment.progress = lessonCount
      ? Math.round((validCompletedLessons.length / lessonCount) * 100)
      : 0;

    await enrollment.save();
    res.status(200).json({
      completedLessons: enrollment.completedLessons,
      progress: enrollment.progress,
    });
  } catch (error) {
    next(error);
  }
};

const getCourseProgress = async (req, res, next) => {
  try {
    const { courseId } = req.params;

    if (!isValidId(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const [course, enrollment] = await Promise.all([
      Course.findById(courseId).select('title status accessType lessons'),
      Enrollment.findOne({ student: req.user._id, course: courseId }),
    ]);

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if (!enrollment) {
      return res.status(403).json({ message: 'You are not enrolled in this course' });
    }
    if (!hasCourseAccess(enrollment, course)) {
      return res.status(403).json({ message: 'Payment is required or your subscription has expired' });
    }

    const validLessonIds = new Set(course.lessons.map((lesson) => lesson._id.toString()));
    const completedLessons = enrollment.completedLessons.filter((id) =>
      validLessonIds.has(id.toString())
    );
    const progress = course.lessons.length
      ? Math.round((completedLessons.length / course.lessons.length) * 100)
      : 0;

    if (
      enrollment.progress !== progress ||
      enrollment.completedLessons.length !== completedLessons.length
    ) {
      enrollment.completedLessons = completedLessons;
      enrollment.progress = progress;
      await enrollment.save();
    }

    res.status(200).json({
      courseId,
      completedLessons,
      totalLessons: course.lessons.length,
      progress,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  enrollInCourse,
  getMyCourses,
  getCourseStudents,
  markLessonComplete,
  getCourseProgress,
};
