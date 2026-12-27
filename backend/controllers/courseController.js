const Course = require('../models/Course');
const CourseAsset = require('../models/CourseAsset');
const Enrollment = require('../models/Enrollment');
const AdminAuditLog = require('../models/AdminAuditLog');
const hasCourseAccess = require('../utils/courseAccess');
const { removeCourseLearningData } = require('../services/learningToolsCleanup');
const { storeCourseThumbnail } = require('../services/courseThumbnailService');
const { getRichTextPlainText, sanitizeRichText } = require('../services/richTextService');

const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(id);
const isPlatformAdmin = (user) => ['admin', 'superadmin'].includes(user.role);
const canManageCourse = (user, course) => {
  const instructorId = course.instructor?._id || course.instructor;
  return isPlatformAdmin(user) || instructorId.toString() === user._id.toString();
};
const getCourseAccessSettingsError = ({ accessType, priceKes, subscriptionDays }) => {
  if (!['free', 'one_time', 'subscription'].includes(accessType)) {
    return 'Select a valid course access type';
  }
  if (accessType !== 'free' && (!Number.isInteger(priceKes) || priceKes < 1)) {
    return 'Paid courses need a whole-number price in KES';
  }
  if (
    accessType === 'subscription' &&
    (!Number.isInteger(subscriptionDays) || subscriptionDays < 1 || subscriptionDays > 3650)
  ) {
    return 'Subscription term must be 1 to 3,650 whole days';
  }
  return null;
};

const uploadCourseThumbnail = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Select a course thumbnail to upload' });
    }
    const thumbnail = await storeCourseThumbnail(req.file);
    res.status(201).json({ thumbnail });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    next(error);
  }
};

const getCourseMedia = async (req, res, next) => {
  try {
    if (!isValidId(req.params.mediaId)) {
      return res.status(400).json({ message: 'Invalid media ID' });
    }

    const asset = await CourseAsset.findOne({
      _id: req.params.mediaId,
      contentType: { $in: ['image/jpeg', 'image/png', 'image/webp'] },
    }).select('contentType data');
    if (!asset) {
      return res.status(404).json({ message: 'Course media not found' });
    }

    res.set({
      'Content-Type': asset.contentType,
      'Content-Length': asset.data.length,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(asset.data);
  } catch (error) {
    next(error);
  }
};

const createCourse = async (req, res, next) => {
  try {
    const {
      title,
      description,
      thumbnail = '',
      thumbnailOrientation = 'auto',
      status = 'published',
      accessType = 'free',
      priceKes = 0,
      subscriptionDays = 30,
    } = req.body;

    if (!title || !description) {
      return res.status(400).json({ message: 'Title and description are required' });
    }
    const safeDescription = sanitizeRichText(description);
    const descriptionLength = getRichTextPlainText(safeDescription).trim().length;
    if (descriptionLength < 10 || descriptionLength > 3000) {
      return res.status(400).json({ message: 'Course description must be between 10 and 3,000 characters' });
    }
    const accessSettingsError = getCourseAccessSettingsError({
      accessType,
      priceKes: accessType === 'free' ? 0 : priceKes,
      subscriptionDays,
    });
    if (accessSettingsError) return res.status(400).json({ message: accessSettingsError });

    const course = await Course.create({
      title,
      description: safeDescription,
      thumbnail,
      thumbnailOrientation,
      status,
      accessType,
      priceKes: accessType === 'free' ? 0 : priceKes,
      subscriptionDays,
      instructor: req.user._id,
    });

    await course.populate('instructor', 'name email avatar');
    res.status(201).json({ course });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const getAllCourses = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 100);
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.user.role === 'instructor') {
      filter.instructor = req.user._id;
    } else if (!(isPlatformAdmin(req.user) && req.query.includeArchived === 'true')) {
      filter.status = { $ne: 'archived' };
      if (req.query.instructor && isValidId(req.query.instructor)) {
        filter.instructor = req.query.instructor;
      }
    }
    if (req.query.search?.trim()) {
      filter.$text = { $search: req.query.search.trim() };
    }

    const [courses, total] = await Promise.all([
      Course.find(filter)
        .select('title description thumbnail thumbnailOrientation instructor status accessType priceKes subscriptionDays lessons._id')
        .populate('instructor', 'name email avatar')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Course.countDocuments(filter),
    ]);

    res.status(200).json({
      courses: courses.map((course) => ({
        ...course.toObject(),
        description: sanitizeRichText(course.description),
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
};

const getCourseById = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findById(req.params.id).populate(
      'instructor',
      'name email avatar'
    );

    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if (req.user.role === 'instructor' && !canManageCourse(req.user, course)) {
      return res.status(403).json({ message: 'You can only view your own courses' });
    }

    let hasAccess = req.user.role !== 'student';
    if (req.user.role === 'student') {
      const enrollment = await Enrollment.findOne({
        student: req.user._id,
        course: course._id,
      });
      hasAccess = hasCourseAccess(enrollment, course);
    }

    const courseData = typeof course.toObject === 'function'
      ? course.toObject()
      : { ...course };
    const lessonCount = courseData.lessons.length;
    if (!hasAccess) courseData.lessons = [];
    courseData.lessonCount = lessonCount;
    courseData.description = sanitizeRichText(courseData.description);
    courseData.lessons.forEach((lesson) => {
      lesson.content = sanitizeRichText(lesson.content);
    });
    res.status(200).json({ course: courseData, hasAccess });
  } catch (error) {
    next(error);
  }
};

const updateCourse = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if (!canManageCourse(req.user, course)) {
      return res.status(403).json({ message: 'You can only update your own courses' });
    }

    const accessType = req.body.accessType !== undefined ? req.body.accessType : course.accessType;
    const priceKes = accessType === 'free'
      ? 0
      : req.body.priceKes !== undefined ? req.body.priceKes : course.priceKes;
    const subscriptionDays = req.body.subscriptionDays !== undefined
      ? req.body.subscriptionDays
      : course.subscriptionDays;
    const accessSettingsError = getCourseAccessSettingsError({
      accessType,
      priceKes,
      subscriptionDays,
    });
    if (accessSettingsError) return res.status(400).json({ message: accessSettingsError });

    const allowedFields = [
      'title',
      'thumbnail',
      'thumbnailOrientation',
      'status',
    ];
    const changedFields = [];
    if (req.body.description !== undefined) {
      const description = sanitizeRichText(req.body.description);
      const descriptionLength = getRichTextPlainText(description).trim().length;
      if (descriptionLength < 10 || descriptionLength > 3000) {
        return res.status(400).json({ message: 'Course description must be between 10 and 3,000 characters' });
      }
      if (course.description !== description) {
        course.description = description;
        changedFields.push('description');
      }
    }
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined && course[field] !== req.body[field]) {
        course[field] = req.body[field];
        changedFields.push(field);
      }
    });
    for (const [field, value] of Object.entries({
      accessType,
      priceKes,
      subscriptionDays,
    })) {
      if (course[field] === value) continue;
      course[field] = value;
      changedFields.push(field);
    }

    await course.save();
    if (['admin', 'superadmin'].includes(req.user.role) && changedFields.length) {
      await AdminAuditLog.create({
        actorId: req.user._id,
        actorName: req.user.name,
        actorEmail: req.user.email,
        action: 'course.updated',
        entityType: 'course',
        entityId: course._id.toString(),
        entityName: course.title,
        details: `Updated ${changedFields.join(', ')}`,
      });
    }
    await course.populate('instructor', 'name email avatar');
    res.status(200).json({ course });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const deleteCourse = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course ID' });
    }

    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    if (!canManageCourse(req.user, course)) {
      return res.status(403).json({ message: 'You can only delete your own courses' });
    }

    const [enrollmentResult] = await Promise.all([
      Enrollment.deleteMany({ course: course._id }),
      course.deleteOne(),
    ]);
    await removeCourseLearningData(course._id);
    if (['admin', 'superadmin'].includes(req.user.role)) {
      await AdminAuditLog.create({
        actorId: req.user._id,
        actorName: req.user.name,
        actorEmail: req.user.email,
        action: 'course.deleted',
        entityType: 'course',
        entityId: course._id.toString(),
        entityName: course.title,
        details: `Course deleted; ${enrollmentResult.deletedCount} enrollment(s) and progress record(s) removed`,
      });
    }
    res.status(200).json({ message: 'Course deleted successfully' });
  } catch (error) {
    next(error);
  }
};

const findOwnedCourse = async (req, res) => {
  if (!isValidId(req.params.courseId)) {
    res.status(400).json({ message: 'Invalid course ID' });
    return null;
  }

  const course = await Course.findById(req.params.courseId);
  if (!course) {
    res.status(404).json({ message: 'Course not found' });
    return null;
  }

  if (!canManageCourse(req.user, course)) {
    res.status(403).json({ message: 'You can only manage lessons for your own courses' });
    return null;
  }

  return course;
};

const addLesson = async (req, res, next) => {
  try {
    const course = await findOwnedCourse(req, res);
    if (!course) return;

    const {
      title,
      videoUrl = '',
      content = '',
      duration = 0,
      chapterTitle = '',
      subchapterTitle = '',
      objectives = [],
      keyTakeaways = [],
    } = req.body;
    if (!title?.trim()) {
      return res.status(400).json({ message: 'Lesson title is required' });
    }

    course.lessons.push({
      title: title.trim(),
      videoUrl,
      content: sanitizeRichText(content),
      duration,
      order: course.lessons.length,
      chapterTitle,
      subchapterTitle,
      objectives,
      keyTakeaways,
    });

    await course.save();
    const lesson = course.lessons[course.lessons.length - 1];
    res.status(201).json({ lesson });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const editLesson = async (req, res, next) => {
  try {
    const course = await findOwnedCourse(req, res);
    if (!course) return;

    if (!isValidId(req.params.lessonId)) {
      return res.status(400).json({ message: 'Invalid lesson ID' });
    }

    const lesson = course.lessons.id(req.params.lessonId);
    if (!lesson) {
      return res.status(404).json({ message: 'Lesson not found' });
    }

    const allowedFields = [
      'title',
      'videoUrl',
      'content',
      'duration',
      'chapterTitle',
      'subchapterTitle',
      'objectives',
      'keyTakeaways',
    ];
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        lesson[field] = field === 'content' ? sanitizeRichText(req.body[field]) : req.body[field];
      }
    });

    await course.save();
    res.status(200).json({ lesson });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const deleteLesson = async (req, res, next) => {
  try {
    const course = await findOwnedCourse(req, res);
    if (!course) return;

    if (!isValidId(req.params.lessonId)) {
      return res.status(400).json({ message: 'Invalid lesson ID' });
    }

    const lesson = course.lessons.id(req.params.lessonId);
    if (!lesson) {
      return res.status(404).json({ message: 'Lesson not found' });
    }

    lesson.deleteOne();
    course.lessons
      .sort((a, b) => a.order - b.order)
      .forEach((item, index) => { item.order = index; });

    await course.save();
    res.status(200).json({ message: 'Lesson deleted successfully' });
  } catch (error) {
    next(error);
  }
};

const reorderLessons = async (req, res, next) => {
  try {
    const course = await findOwnedCourse(req, res);
    if (!course) return;

    const { lessonIds } = req.body;
    if (!Array.isArray(lessonIds) || lessonIds.length !== course.lessons.length) {
      return res.status(400).json({ message: 'lessonIds must contain every lesson exactly once' });
    }

    const lessonMap = new Map(course.lessons.map((lesson) => [lesson._id.toString(), lesson]));
    const uniqueIds = new Set(lessonIds);

    if (
      uniqueIds.size !== lessonIds.length ||
      lessonIds.some((id) => !lessonMap.has(id))
    ) {
      return res.status(400).json({ message: 'lessonIds contains missing or duplicate lessons' });
    }

    course.lessons = lessonIds.map((id, index) => {
      const lesson = lessonMap.get(id);
      lesson.order = index;
      return lesson;
    });
    await course.save();
    res.status(200).json({ lessons: course.lessons });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
