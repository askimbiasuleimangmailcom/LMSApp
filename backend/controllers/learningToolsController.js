const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Course = require('../models/Course');
const CourseEvent = require('../models/CourseEvent');
const CourseResource = require('../models/CourseResource');
const DiscussionPost = require('../models/DiscussionPost');
const Enrollment = require('../models/Enrollment');
const hasCourseAccess = require('../utils/courseAccess');
const {
  getLearningFile,
  removeLearningFile,
  storeLearningFile,
} = require('../services/learningFileService');
const { getRichTextPlainText, sanitizeRichText } = require('../services/richTextService');

const isValidId = (id) => typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
const isInstructor = (user) => user.role === 'instructor';
const isAdmin = (user) => ['admin', 'superadmin'].includes(user.role);
const canManageWorkspace = (user) => isInstructor(user) || isAdmin(user);
const getFileName = (originalName) => (
  String(originalName || 'course-file.pdf').replace(/[\\/\r\n]/g, '').slice(0, 200) || 'course-file.pdf'
);
const isValidClientMutationId = (value) => (
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
);
const findSubmissionWithFingerprint = (filter) => {
  const query = AssignmentSubmission.findOne(filter);
  return typeof query?.select === 'function'
    ? query.select('+requestFingerprint')
    : query;
};
const getSubmissionFingerprint = async (text, file, existing) => {
  const hash = crypto.createHash('sha256');
  hash.update(text);
  hash.update('\0');
  if (file) {
    const data = Buffer.isBuffer(file.buffer) ? file.buffer : await fs.readFile(file.path);
    hash.update(getFileName(file.originalname));
    hash.update('\0');
    hash.update(data);
  } else if (existing?.file?.storageKey) {
    hash.update(existing.file.storageKey);
    hash.update('\0');
    hash.update(existing.file.originalName || '');
  }
  return hash.digest('hex');
};
const publicSubmission = (submission) => {
  const result = typeof submission.toObject === 'function'
    ? submission.toObject()
    : { ...submission };
  delete result.requestFingerprint;
  return result;
};
const resolveDiscussionReplay = async ({
  authorId,
  clientMutationId,
  content,
  courseId,
  parentId,
  res,
}) => {
  if (!clientMutationId) return false;
  const existing = await DiscussionPost.findOne({ author: authorId, clientMutationId });
  if (!existing) return false;
  const sameRequest = String(existing.course) === String(courseId)
    && String(existing.parent || '') === String(parentId || '')
    && existing.content === content;
  if (!sameRequest) {
    res.status(409).json({ message: 'This discussion request ID was already used for different content' });
    return true;
  }
  await existing.populate('author', 'name role avatar');
  res.status(200).json({ post: existing, replayed: true });
  return true;
};
const getFolderPath = (value) => {
  if (typeof value !== 'string' || value.length > 500) return null;
  const parts = value.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.some((part) => part === '.' || part === '..' || /[\u0000-\u001f]/.test(part))) {
    return null;
  }
  return parts.join('/');
};
const validateCoverImage = (value) => {
  if (typeof value !== 'string' || value.trim().length > 2048) return null;
  if (!value.trim()) return '';
  try {
    const parsed = new URL(value.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

const getCourseAccess = async (courseId, user, res) => {
  if (!isValidId(courseId)) {
    res.status(400).json({ message: 'A valid course ID is required' });
    return null;
  }
  const course = await Course.findById(courseId).select('title instructor status accessType');
  if (!course) {
    res.status(404).json({ message: 'Course not found' });
    return null;
  }
  if (user.role === 'student') {
    const enrollment = await Enrollment.findOne({ student: user._id, course: course._id });
    if (!enrollment || !hasCourseAccess(enrollment, course)) {
      res.status(403).json({ message: 'You need active course access to use this feature' });
      return null;
    }
  } else if (isInstructor(user) && course.instructor.toString() !== user._id.toString()) {
    res.status(403).json({ message: 'You can only manage your own courses' });
    return null;
  }
  return course;
};

const getAssignmentForUser = async (assignmentId, user, res) => {
  if (!isValidId(assignmentId)) {
    res.status(400).json({ message: 'Invalid assignment ID' });
    return null;
  }
  const assignment = await Assignment.findById(assignmentId);
  if (!assignment) {
    res.status(404).json({ message: 'Assignment not found' });
    return null;
  }
  const course = await getCourseAccess(String(assignment.course), user, res);
  return course ? { assignment, course } : null;
};

const listAssignments = async (req, res, next) => {
  try {
    const course = await getCourseAccess(req.query.courseId, req.user, res);
    if (!course) return;
    const assignments = await Assignment.find({ course: course._id })
      .sort({ dueAt: 1, createdAt: -1 })
      .lean();

    if (req.user.role === 'student') {
      const submissions = await AssignmentSubmission.find({
        course: course._id,
        student: req.user._id,
      }).lean();
      const byAssignment = new Map(submissions.map((item) => [String(item.assignment), item]));
      return res.status(200).json({
        assignments: assignments.map((item) => ({
          ...item,
          instructions: sanitizeRichText(item.instructions),
          submission: byAssignment.get(String(item._id)) || null,
        })),
      });
    }

    const submissions = await AssignmentSubmission.find({ course: course._id })
      .populate('student', 'name email')
      .populate('gradedBy', 'name')
      .sort({ submittedAt: -1 })
      .lean();
    const byAssignment = new Map();
    submissions.forEach((item) => {
      const key = String(item.assignment);
      if (!byAssignment.has(key)) byAssignment.set(key, []);
      byAssignment.get(key).push(item);
    });
    return res.status(200).json({
      assignments: assignments.map((item) => ({
        ...item,
        instructions: sanitizeRichText(item.instructions),
        submissions: byAssignment.get(String(item._id)) || [],
      })),
    });
  } catch (error) {
    next(error);
  }
};

const createAssignment = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can manage assignments' });
    }
    const { courseId, title, instructions, dueAt, maxPoints = 100 } = req.body || {};
    const course = await getCourseAccess(courseId, req.user, res);
    if (!course) return;
    const parsedDate = new Date(dueAt);
    const parsedPoints = Number(maxPoints);
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 150) {
      return res.status(400).json({ message: 'Assignment title is required and must be 150 characters or fewer' });
    }
    const safeInstructions = sanitizeRichText(instructions);
    const instructionLength = getRichTextPlainText(safeInstructions).trim().length;
    if (typeof instructions !== 'string' || instructionLength < 1 || instructionLength > 5000) {
      return res.status(400).json({ message: 'Assignment instructions are required and must be 5,000 characters or fewer' });
    }
    if (!dueAt || Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ message: 'Enter a valid assignment due date' });
    }
    if (!Number.isInteger(parsedPoints) || parsedPoints < 1 || parsedPoints > 10000) {
      return res.status(400).json({ message: 'Maximum points must be a whole number between 1 and 10,000' });
    }

    const assignment = await Assignment.create({
      course: course._id,
      instructor: course.instructor,
      title: title.trim(),
      instructions: safeInstructions,
      dueAt: parsedDate,
      maxPoints: parsedPoints,
    });
    return res.status(201).json({ assignment });
  } catch (error) {
    next(error);
  }
};

const updateAssignment = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can edit assignments' });
    }
    const result = await getAssignmentForUser(req.params.assignmentId, req.user, res);
    if (!result) return;
    const { assignment } = result;
    const { title, instructions, dueAt, maxPoints } = req.body || {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.trim().length > 150) {
        return res.status(400).json({ message: 'Assignment title is required and must be 150 characters or fewer' });
      }
      assignment.title = title.trim();
    }
    if (instructions !== undefined) {
      const safeInstructions = sanitizeRichText(instructions);
      const instructionLength = getRichTextPlainText(safeInstructions).trim().length;
      if (typeof instructions !== 'string' || instructionLength < 1 || instructionLength > 5000) {
        return res.status(400).json({ message: 'Assignment instructions are required and must be 5,000 characters or fewer' });
      }
      assignment.instructions = safeInstructions;
    }
    if (dueAt !== undefined) {
      const parsedDate = new Date(dueAt);
      if (!dueAt || Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ message: 'Enter a valid assignment due date' });
      }
      assignment.dueAt = parsedDate;
    }
    if (maxPoints !== undefined) {
      const parsedPoints = Number(maxPoints);
      if (!Number.isInteger(parsedPoints) || parsedPoints < 1 || parsedPoints > 10000) {
        return res.status(400).json({ message: 'Maximum points must be a whole number between 1 and 10,000' });
      }
      const highestGrade = await AssignmentSubmission.findOne({
        assignment: assignment._id,
        points: { $gt: parsedPoints },
      }).select('_id').lean();
      if (highestGrade) {
        return res.status(409).json({ message: 'Maximum points cannot be lower than an existing grade' });
      }
      assignment.maxPoints = parsedPoints;
    }
    await assignment.save();
    return res.status(200).json({ assignment });
  } catch (error) {
    next(error);
  }
};

const deleteAssignment = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can delete assignments' });
    }
    const result = await getAssignmentForUser(req.params.assignmentId, req.user, res);
    if (!result) return;
    const { assignment } = result;
    const submissions = await AssignmentSubmission.find({ assignment: assignment._id })
      .select('file.storageKey')
      .lean();
    await Promise.all([
      AssignmentSubmission.deleteMany({ assignment: assignment._id }),
      assignment.deleteOne(),
    ]);
    await Promise.all(submissions
      .map((submission) => submission.file?.storageKey)
      .filter(Boolean)
      .map((storageKey) => removeLearningFile(storageKey).catch((error) => {
        console.error(`Assignment file cleanup failed: ${error.code || error.name}`);
      })));
    return res.status(200).json({ message: 'Assignment and submissions removed' });
  } catch (error) {
    next(error);
  }
};

const submitAssignment = async (req, res, next) => {
  let storedFile = '';
  let clientMutationId = null;
  let requestFingerprint = '';
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ message: 'Only students can submit assignments' });
    }
    const rawMutationId = req.body?.clientMutationId;
    if (rawMutationId && !isValidClientMutationId(rawMutationId)) {
      return res.status(400).json({ message: 'Invalid assignment submission request ID' });
    }
    clientMutationId = rawMutationId || null;
    const result = await getAssignmentForUser(req.params.assignmentId, req.user, res);
    if (!result) return;
    const { assignment, course } = result;
    const existing = await findSubmissionWithFingerprint({
      assignment: assignment._id,
      student: req.user._id,
    });
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (text.length > 20000) {
      return res.status(400).json({ message: 'Submission text must be 20,000 characters or fewer' });
    }
    if (!text && !req.file && !existing?.file?.storageKey) {
      return res.status(400).json({ message: 'Enter submission text or attach a supported file' });
    }
    if (clientMutationId) {
      requestFingerprint = await getSubmissionFingerprint(text, req.file, existing);
      if (existing?.clientMutationId === clientMutationId) {
        if (existing.requestFingerprint !== requestFingerprint) {
          return res.status(409).json({ message: 'This submission request ID was already used for different content' });
        }
        return res.status(200).json({ submission: publicSubmission(existing), replayed: true });
      }
    }
    if (new Date() >= assignment.dueAt) {
      return res.status(409).json({ message: 'The assignment submission deadline has passed' });
    }
    if (existing?.gradedAt) {
      return res.status(409).json({ message: 'A graded submission can no longer be changed' });
    }
    if (req.file) storedFile = await storeLearningFile(req.file);

    const submission = existing || new AssignmentSubmission({
      assignment: assignment._id,
      course: course._id,
      student: req.user._id,
    });
    const previousFile = submission.file?.storageKey;
    submission.text = text;
    if (storedFile) {
      submission.file = {
        storageKey: storedFile,
        originalName: getFileName(req.file.originalname),
      };
    }
    submission.clientMutationId = clientMutationId || undefined;
    submission.requestFingerprint = clientMutationId ? requestFingerprint : undefined;
    submission.submittedAt = new Date();
    await submission.save();
    if (storedFile && previousFile) {
      await removeLearningFile(previousFile).catch((error) => {
        console.error(`Old assignment file cleanup failed: ${error.code || error.name}`);
      });
    }
    return res.status(existing ? 200 : 201).json({ submission: publicSubmission(submission) });
  } catch (error) {
    if (storedFile) {
      await removeLearningFile(storedFile).catch((cleanupError) => {
        console.error(`Assignment file cleanup failed: ${cleanupError.code || cleanupError.name}`);
      });
    }
    if (error.code === 11000) {
      if (clientMutationId) {
        try {
          const duplicate = await findSubmissionWithFingerprint({
            student: req.user._id,
            clientMutationId,
          });
          if (duplicate) {
            if (String(duplicate.assignment) !== String(req.params.assignmentId)) {
              return res.status(409).json({ message: 'This submission request ID was already used' });
            }
            if (duplicate.requestFingerprint !== requestFingerprint) {
              return res.status(409).json({ message: 'This submission request ID was already used for different content' });
            }
            return res.status(200).json({ submission: publicSubmission(duplicate), replayed: true });
          }
        } catch (lookupError) {
          return next(lookupError);
        }
      }
      return res.status(409).json({ message: 'An assignment submission already exists for this student' });
    }
    next(error);
  }
};

const gradeSubmission = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can grade submissions' });
    }
    if (!isValidId(req.params.submissionId)) {
      return res.status(400).json({ message: 'Invalid submission ID' });
    }
    const submission = await AssignmentSubmission.findById(req.params.submissionId);
    if (!submission) return res.status(404).json({ message: 'Submission not found' });
    const result = await getAssignmentForUser(String(submission.assignment), req.user, res);
    if (!result) return;
    const { assignment } = result;
    if (!Number.isFinite(req.body?.points) || req.body.points < 0 || req.body.points > assignment.maxPoints) {
      return res.status(400).json({ message: `Grade must be between 0 and ${assignment.maxPoints}` });
    }
    if (typeof req.body.feedback !== 'string' || req.body.feedback.length > 5000) {
      return res.status(400).json({ message: 'Feedback must be 5,000 characters or fewer' });
    }
    submission.points = req.body.points;
    submission.feedback = req.body.feedback.trim();
    submission.gradedBy = req.user._id;
    submission.gradedAt = new Date();
    await submission.save();
    await submission.populate([
      { path: 'student', select: 'name email' },
      { path: 'gradedBy', select: 'name' },
    ]);
    return res.status(200).json({ submission });
  } catch (error) {
    next(error);
  }
};

const listGrades = async (req, res, next) => {
  try {
    const course = await getCourseAccess(req.query.courseId, req.user, res);
    if (!course) return;
    const filter = { course: course._id };
    if (req.user.role === 'student') filter.student = req.user._id;
    const submissions = await AssignmentSubmission.find(filter)
      .populate('assignment', 'title dueAt maxPoints')
      .populate('student', 'name email')
      .populate('gradedBy', 'name')
      .sort({ updatedAt: -1 })
      .lean();
    return res.status(200).json({ grades: submissions });
  } catch (error) {
    next(error);
  }
};

const listDiscussionPosts = async (req, res, next) => {
  try {
    const course = await getCourseAccess(req.query.courseId, req.user, res);
    if (!course) return;
    const posts = await DiscussionPost.find({ course: course._id })
      .populate('author', 'name role avatar')
      .populate('parent', 'content author')
      .sort({ createdAt: 1 })
      .lean();
    return res.status(200).json({ posts });
  } catch (error) {
    next(error);
  }
};

const createDiscussionPost = async (req, res, next) => {
  try {
    if (!['student', 'instructor', 'admin', 'superadmin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'This role cannot post in discussions' });
    }
    const { courseId, parentId, content } = req.body || {};
    const rawMutationId = req.body?.clientMutationId;
    if (rawMutationId && !isValidClientMutationId(rawMutationId)) {
      return res.status(400).json({ message: 'Invalid discussion request ID' });
    }
    const clientMutationId = rawMutationId || null;
    const course = await getCourseAccess(courseId, req.user, res);
    if (!course) return;
    if (typeof content !== 'string' || !content.trim() || content.trim().length > 5000) {
      return res.status(400).json({ message: 'Discussion posts must contain 1 to 5,000 characters' });
    }
    let parent = null;
    if (parentId) {
      if (!isValidId(parentId)) {
        return res.status(400).json({ message: 'Invalid discussion reply target' });
      }
      parent = await DiscussionPost.findOne({ _id: parentId, course: course._id });
      if (!parent) return res.status(404).json({ message: 'Discussion post not found' });
      if (parent.deletedAt) {
        return res.status(409).json({ message: 'You cannot reply to a removed discussion' });
      }
      if (parent.parent) {
        return res.status(400).json({ message: 'Reply to the original discussion topic' });
      }
    }
    const normalizedContent = content.trim();
    const normalizedParentId = parent?._id || null;
    if (await resolveDiscussionReplay({
      authorId: req.user._id,
      clientMutationId,
      content: normalizedContent,
      courseId: course._id,
      parentId: normalizedParentId,
      res,
    })) return;
    let post;
    try {
      post = await DiscussionPost.create({
        course: course._id,
        parent: normalizedParentId,
        author: req.user._id,
        content: normalizedContent,
        clientMutationId: clientMutationId || undefined,
      });
    } catch (error) {
      if (error.code !== 11000 || !clientMutationId) throw error;
      if (await resolveDiscussionReplay({
        authorId: req.user._id,
        clientMutationId,
        content: normalizedContent,
        courseId: course._id,
        parentId: normalizedParentId,
        res,
      })) return;
      throw error;
    }
    await post.populate('author', 'name role avatar');
    return res.status(201).json({ post });
  } catch (error) {
    next(error);
  }
};

const updateDiscussionPost = async (req, res, next) => {
  try {
    if (!isValidId(req.params.postId)) {
      return res.status(400).json({ message: 'Invalid discussion post ID' });
    }
    const post = await DiscussionPost.findById(req.params.postId);
    if (!post) return res.status(404).json({ message: 'Discussion post not found' });
    const course = await getCourseAccess(String(post.course), req.user, res);
    if (!course) return;
    const isOwnStudentPost = req.user.role === 'student' &&
      String(post.author) === String(req.user._id);
    if (!isOwnStudentPost && !canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'You can only edit your own discussion posts' });
    }
    if (post.deletedAt) {
      return res.status(409).json({ message: 'A deleted discussion post cannot be edited' });
    }
    const { content } = req.body || {};
    if (typeof content !== 'string' || !content.trim() || content.trim().length > 5000) {
      return res.status(400).json({ message: 'Discussion posts must contain 1 to 5,000 characters' });
    }
    post.content = content.trim();
    await post.save();
    await post.populate('author', 'name role avatar');
    return res.status(200).json({ post });
  } catch (error) {
    next(error);
  }
};

const deleteDiscussionPost = async (req, res, next) => {
  try {
    if (!isValidId(req.params.postId)) {
      return res.status(400).json({ message: 'Invalid discussion post ID' });
    }
    const post = await DiscussionPost.findById(req.params.postId);
    if (!post) return res.status(404).json({ message: 'Discussion post not found' });
    const course = await getCourseAccess(String(post.course), req.user, res);
    if (!course) return;
    const isOwnStudentPost = req.user.role === 'student' &&
      String(post.author) === String(req.user._id);
    if (!isOwnStudentPost && !canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'You can only delete your own discussion posts' });
    }
    if (isOwnStudentPost && !post.parent && await DiscussionPost.exists({ parent: post._id })) {
      post.content = 'This discussion was removed by its author.';
      post.deletedAt = new Date();
      await post.save();
      return res.status(200).json({ message: 'Discussion post removed; replies are retained' });
    }
    if (canManageWorkspace(req.user)) {
      await DiscussionPost.deleteMany({ $or: [{ _id: post._id }, { parent: post._id }] });
    } else {
      await post.deleteOne();
    }
    return res.status(200).json({ message: 'Discussion post removed' });
  } catch (error) {
    next(error);
  }
};

const listSchedule = async (req, res, next) => {
  try {
    const course = await getCourseAccess(req.query.courseId, req.user, res);
    if (!course) return;
    const events = await CourseEvent.find({ course: course._id })
      .sort({ startsAt: 1 })
      .lean();
    return res.status(200).json({ events });
  } catch (error) {
    next(error);
  }
};

const createScheduleEvent = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can manage schedule events' });
    }
    const {
      courseId, title, description = '', startsAt, endsAt = null, location = '',
    } = req.body || {};
    const course = await getCourseAccess(courseId, req.user, res);
    if (!course) return;
    const startDate = new Date(startsAt);
    const endDate = endsAt ? new Date(endsAt) : null;
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 150) {
      return res.status(400).json({ message: 'Event title is required and must be 150 characters or fewer' });
    }
    if (Number.isNaN(startDate.getTime()) || (endDate && Number.isNaN(endDate.getTime()))) {
      return res.status(400).json({ message: 'Enter valid event dates and times' });
    }
    if (endDate && endDate < startDate) {
      return res.status(400).json({ message: 'Event end time must be after its start time' });
    }
    if (
      typeof description !== 'string' || description.length > 2000 ||
      typeof location !== 'string' || location.length > 250
    ) {
      return res.status(400).json({ message: 'Event details exceed the allowed length' });
    }
    const event = await CourseEvent.create({
      course: course._id,
      instructor: course.instructor,
      title: title.trim(),
      description: description.trim(),
      startsAt: startDate,
      endsAt: endDate,
      location: location.trim(),
    });
    return res.status(201).json({ event });
  } catch (error) {
    next(error);
  }
};

const updateScheduleEvent = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can edit schedule events' });
    }
    if (!isValidId(req.params.eventId)) {
      return res.status(400).json({ message: 'Invalid schedule event ID' });
    }
    const event = await CourseEvent.findById(req.params.eventId);
    if (!event) return res.status(404).json({ message: 'Schedule event not found' });
    const course = await getCourseAccess(String(event.course), req.user, res);
    if (!course) return;
    const { title, description, startsAt, endsAt, location } = req.body || {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.trim().length > 150) {
        return res.status(400).json({ message: 'Event title is required and must be 150 characters or fewer' });
      }
      event.title = title.trim();
    }
    if (description !== undefined) {
      if (typeof description !== 'string' || description.length > 2000) {
        return res.status(400).json({ message: 'Event details exceed the allowed length' });
      }
      event.description = description.trim();
    }
    if (location !== undefined) {
      if (typeof location !== 'string' || location.length > 250) {
        return res.status(400).json({ message: 'Event details exceed the allowed length' });
      }
      event.location = location.trim();
    }
    if (startsAt !== undefined) {
      const startDate = new Date(startsAt);
      if (Number.isNaN(startDate.getTime())) {
        return res.status(400).json({ message: 'Enter a valid event start time' });
      }
      event.startsAt = startDate;
    }
    if (endsAt !== undefined) {
      const endDate = endsAt ? new Date(endsAt) : null;
      if (endsAt && Number.isNaN(endDate.getTime())) {
        return res.status(400).json({ message: 'Enter a valid event end time' });
      }
      event.endsAt = endDate;
    }
    if (event.endsAt && event.endsAt < event.startsAt) {
      return res.status(400).json({ message: 'Event end time must be after its start time' });
    }
    await event.save();
    return res.status(200).json({ event });
  } catch (error) {
    next(error);
  }
};

const deleteScheduleEvent = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can remove schedule events' });
    }
    if (!isValidId(req.params.eventId)) {
      return res.status(400).json({ message: 'Invalid schedule event ID' });
    }
    const event = await CourseEvent.findById(req.params.eventId);
    if (!event) return res.status(404).json({ message: 'Schedule event not found' });
    const course = await getCourseAccess(String(event.course), req.user, res);
    if (!course) return;
    await event.deleteOne();
    return res.status(200).json({ message: 'Schedule event removed' });
  } catch (error) {
    next(error);
  }
};

const listResources = async (req, res, next) => {
  try {
    const course = await getCourseAccess(req.query.courseId, req.user, res);
    if (!course) return;
    const resources = await CourseResource.find({ course: course._id })
      .sort({ createdAt: -1 })
      .lean();
    return res.status(200).json({
      resources: resources.map((resource) => ({
        ...resource,
        description: sanitizeRichText(resource.description),
        downloadUrl: resource.type === 'file'
          ? `/learning-tools/resources/${resource._id}/download`
          : '',
      })),
    });
  } catch (error) {
    next(error);
  }
};

const createResource = async (req, res, next) => {
  const storedFiles = [];
  const createdResources = [];
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can manage resources' });
    }
    const {
      courseId, title = '', description = '', coverImage = '', type, url = '',
    } = req.body || {};
    const files = req.files || (req.file ? [req.file] : []);
    const rawFolderPaths = req.body?.folderPaths;
    const folderPaths = Array.isArray(rawFolderPaths)
      ? rawFolderPaths
      : rawFolderPaths === undefined ? [] : [rawFolderPaths];
    const course = await getCourseAccess(courseId, req.user, res);
    if (!course) return;
    const safeDescription = sanitizeRichText(description);
    if (typeof description !== 'string' || getRichTextPlainText(safeDescription).length > 2000) {
      return res.status(400).json({ message: 'Resource description must be 2,000 characters or fewer' });
    }
    if (!['file', 'link'].includes(type)) {
      return res.status(400).json({ message: 'Choose files or an external link' });
    }
    if (typeof title !== 'string' || title.trim().length > 150) {
      return res.status(400).json({ message: 'Resource title must be 150 characters or fewer' });
    }
    const safeCoverImage = validateCoverImage(coverImage);
    if (safeCoverImage === null) {
      return res.status(400).json({ message: 'Enter a valid HTTP or HTTPS cover image URL' });
    }
    if (type === 'file' && !files.length) {
      return res.status(400).json({ message: 'Select at least one supported file to upload' });
    }
    if (type === 'link' && files.length) {
      return res.status(400).json({ message: 'Remove the files before adding an external link' });
    }
    if (folderPaths.length && folderPaths.length !== files.length) {
      return res.status(400).json({ message: 'Each uploaded file must have a matching folder path' });
    }
    const safeFolderPaths = files.map((file, index) => {
      const folderPath = getFolderPath(folderPaths[index] || '');
      return folderPath === null ? null : folderPath;
    });
    if (safeFolderPaths.includes(null)) {
      return res.status(400).json({ message: 'The uploaded folder path is invalid' });
    }
    let safeUrl = '';
    if (type === 'link') {
      try {
        if (typeof url !== 'string' || !url.trim() || url.length > 2048) {
          throw new Error('Invalid URL length');
        }
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol');
        safeUrl = parsed.toString();
      } catch {
        return res.status(400).json({ message: 'Enter a valid HTTP or HTTPS resource link' });
      }
    }
    if (type === 'file') {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const storageKey = await storeLearningFile(file);
        storedFiles.push(storageKey);
        const originalName = getFileName(file.originalname);
        const resource = await CourseResource.create({
          course: course._id,
          instructor: course.instructor,
          title: (files.length === 1 && title.trim() ? title.trim() : originalName).slice(0, 150),
          description: safeDescription,
          coverImage: safeCoverImage,
          type,
          file: { storageKey, originalName, folderPath: safeFolderPaths[index] },
        });
        createdResources.push(resource);
      }
    } else {
      if (!title.trim()) {
        return res.status(400).json({ message: 'Resource title is required for external links' });
      }
      const resource = await CourseResource.create({
        course: course._id,
        instructor: course.instructor,
        title: title.trim(),
        description: safeDescription,
        coverImage: safeCoverImage,
        type,
        url: safeUrl,
      });
      createdResources.push(resource);
    }
    const resources = createdResources.map((resource) => ({
      ...resource.toObject(),
      downloadUrl: resource.type === 'file' ? `/learning-tools/resources/${resource._id}/download` : '',
    }));
    return res.status(201).json({
      resource: resources[0],
      resources,
    });
  } catch (error) {
    if (createdResources.length) {
      await CourseResource.deleteMany({ _id: { $in: createdResources.map((resource) => resource._id) } })
        .catch((cleanupError) => {
          console.error(`Resource record cleanup failed: ${cleanupError.code || cleanupError.name}`);
        });
    }
    await Promise.all(storedFiles.map((storageKey) => removeLearningFile(storageKey).catch((cleanupError) => {
      console.error(`Resource file cleanup failed: ${cleanupError.code || cleanupError.name}`);
    })));
    next(error);
  }
};

const updateResource = async (req, res, next) => {
  let storedFile = '';
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can edit resources' });
    }
    if (!isValidId(req.params.resourceId)) {
      return res.status(400).json({ message: 'Invalid resource ID' });
    }
    const resource = await CourseResource.findById(req.params.resourceId);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });
    const course = await getCourseAccess(String(resource.course), req.user, res);
    if (!course) return;
    const {
      title,
      description,
      coverImage,
      type = resource.type,
      url,
    } = req.body || {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.trim().length > 150) {
        return res.status(400).json({ message: 'Resource title is required and must be 150 characters or fewer' });
      }
      resource.title = title.trim();
    }
    if (description !== undefined) {
      const safeDescription = sanitizeRichText(description);
      if (typeof description !== 'string' || getRichTextPlainText(safeDescription).length > 2000) {
        return res.status(400).json({ message: 'Resource description must be 2,000 characters or fewer' });
      }
      resource.description = safeDescription;
    }
    if (coverImage !== undefined) {
      const safeCoverImage = validateCoverImage(coverImage);
      if (safeCoverImage === null) {
        return res.status(400).json({ message: 'Enter a valid HTTP or HTTPS cover image URL' });
      }
      resource.coverImage = safeCoverImage;
    }
    if (!['file', 'link'].includes(type)) {
      return res.status(400).json({ message: 'Choose files or an external link' });
    }
    const previousFile = resource.file?.storageKey;
    if (type === 'file') {
      if (req.file) storedFile = await storeLearningFile(req.file);
      if (type !== resource.type && !storedFile) {
        return res.status(400).json({ message: 'Select a file to replace this resource link' });
      }
      resource.type = 'file';
      resource.url = '';
      if (storedFile) {
        resource.file = {
          storageKey: storedFile,
          originalName: getFileName(req.file.originalname),
          folderPath: resource.file?.folderPath || '',
        };
      }
    } else {
      if (req.file) {
        return res.status(400).json({ message: 'Remove the file before switching to an external link' });
      }
      const link = url === undefined ? resource.url : url;
      try {
        if (typeof link !== 'string' || !link.trim() || link.length > 2048) {
          throw new Error('Invalid URL length');
        }
        const parsed = new URL(link);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol');
        resource.url = parsed.toString();
      } catch {
        return res.status(400).json({ message: 'Enter a valid HTTP or HTTPS resource link' });
      }
      resource.type = 'link';
      resource.file = { storageKey: '', originalName: '' };
    }
    await resource.save();
    if (previousFile && previousFile !== resource.file?.storageKey) {
      await removeLearningFile(previousFile).catch((error) => {
        console.error(`Old resource file cleanup failed: ${error.code || error.name}`);
      });
    }
    return res.status(200).json({
      resource: {
        ...resource.toObject(),
        downloadUrl: resource.type === 'file'
          ? `/learning-tools/resources/${resource._id}/download`
          : '',
      },
    });
  } catch (error) {
    if (storedFile) {
      await removeLearningFile(storedFile).catch((cleanupError) => {
        console.error(`Resource file cleanup failed: ${cleanupError.code || cleanupError.name}`);
      });
    }
    next(error);
  }
};

const deleteResource = async (req, res, next) => {
  try {
    if (!canManageWorkspace(req.user)) {
      return res.status(403).json({ message: 'Only instructors and administrators can remove resources' });
    }
    if (!isValidId(req.params.resourceId)) {
      return res.status(400).json({ message: 'Invalid resource ID' });
    }
    const resource = await CourseResource.findById(req.params.resourceId);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });
    const course = await getCourseAccess(String(resource.course), req.user, res);
    if (!course) return;
    await resource.deleteOne();
    if (resource.file?.storageKey) {
      await removeLearningFile(resource.file.storageKey).catch((error) => {
        console.error(`Resource file cleanup failed: ${error.code || error.name}`);
      });
    }
    return res.status(200).json({ message: 'Resource removed' });
  } catch (error) {
    next(error);
  }
};

const downloadResource = async (req, res, next) => {
  try {
    if (!isValidId(req.params.resourceId)) {
      return res.status(400).json({ message: 'Invalid resource ID' });
    }
    const resource = await CourseResource.findById(req.params.resourceId);
    if (!resource || resource.type !== 'file' || !resource.file?.storageKey) {
      return res.status(404).json({ message: 'Resource file not found' });
    }
    const course = await getCourseAccess(String(resource.course), req.user, res);
    if (!course) return;
    const file = await getLearningFile(resource.file.storageKey);
    res.set('Cache-Control', 'private, no-store');
    if (file.data) {
      return res
        .type(file.contentType || 'application/octet-stream')
        .attachment(resource.file.originalName)
        .send(file.data);
    }
    return res.download(
      file.path,
      resource.file.originalName,
      (error) => {
        if (error && !res.headersSent) {
          res.status(404).json({ message: 'Resource file is no longer available' });
        } else if (error) {
          next(error);
        }
      }
    );
  } catch (error) {
    next(error);
  }
};

const downloadSubmission = async (req, res, next) => {
  try {
    if (!isValidId(req.params.submissionId)) {
      return res.status(400).json({ message: 'Invalid submission ID' });
    }
    const submission = await AssignmentSubmission.findById(req.params.submissionId);
    if (!submission || !submission.file?.storageKey) {
      return res.status(404).json({ message: 'Submission file not found' });
    }
    if (req.user.role === 'student' && String(submission.student) !== String(req.user._id)) {
      return res.status(403).json({ message: 'You can only access your own submission files' });
    }
    const course = await getCourseAccess(String(submission.course), req.user, res);
    if (!course) return;
    const file = await getLearningFile(submission.file.storageKey);
    res.set('Cache-Control', 'private, no-store');
    if (file.data) {
      return res
        .type(file.contentType || 'application/octet-stream')
        .attachment(submission.file.originalName)
        .send(file.data);
    }
    return res.download(
      file.path,
      submission.file.originalName,
      (error) => {
        if (error && !res.headersSent) {
          res.status(404).json({ message: 'Submission file is no longer available' });
        } else if (error) {
          next(error);
        }
      }
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
