const User = require('../models/User');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const SchoolClass = require('../models/SchoolClass');
const AdminAuditLog = require('../models/AdminAuditLog');
const { getRichTextPlainText, sanitizeRichText } = require('../services/richTextService');
const { removeCourseLearningData, removeStudentLearningData } = require('../services/learningToolsCleanup');
const auditDateFilter = require('../utils/auditDateFilter');

const roles = ['student', 'instructor', 'admin', 'superadmin'];
const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(id);
const isSuperAdmin = (user) => user.role === 'superadmin';
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getPagination = (query, defaultLimit = 25) => {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
};

const requireSuperAdmin = (req, res) => {
  if (isSuperAdmin(req.user)) return true;
  res.status(403).json({ message: 'Only a Super Admin can perform this action' });
  return false;
};

const recordAudit = (actor, action, entityType, entityId, entityName, details = '') =>
  AdminAuditLog.create({
    actorId: actor._id,
    actorName: actor.name,
    actorEmail: actor.email,
    action,
    entityType,
    entityId: entityId.toString(),
    entityName,
    details,
  });

const serializeUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  avatar: user.avatar,
  createdAt: user.createdAt,
  twoFactorMethods: user.twoFactorMethods || [],
  twoFactorSetupRequired: Boolean(user.twoFactorSetupRequired),
  specialization: user.profile?.specialization || '',
  subjects: user.profile?.subjects || [],
});

const listUsers = async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);
    const filter = {};
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: expression }, { email: expression }];
    }
    if (req.query.role && req.query.role !== 'all') {
      if (!roles.includes(req.query.role)) {
        return res.status(400).json({ message: 'A valid account role is required' });
      }
      filter.role = req.query.role;
    }
    if (req.query.status === 'active') filter.isActive = { $ne: false };
    if (req.query.status === 'suspended') filter.isActive = false;
    if (req.query.status && !['all', 'active', 'suspended'].includes(req.query.status)) {
      return res.status(400).json({ message: 'A valid account status is required' });
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('name email role isActive avatar createdAt twoFactorMethods twoFactorSetupRequired profile.specialization profile.subjects')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      User.countDocuments(filter),
    ]);

    res.status(200).json({
      users,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
};

const createUser = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { name, email, password, role, specialization, subjects } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ message: 'Name must contain at least 2 characters' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ message: 'Enter a valid email address' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ message: 'Initial password must contain at least 8 characters' });
    }
    if (!roles.includes(role)) return res.status(400).json({ message: 'A valid account role is required' });
    const user = await User.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      role,
      twoFactorSetupRequired: ['admin', 'superadmin'].includes(role),
      profile: {
        specialization: typeof specialization === 'string' ? specialization.trim().slice(0, 160) : '',
        subjects: Array.isArray(subjects) ? subjects : [],
      },
    });
    await recordAudit(req.user, 'user.created', 'user', user._id, user.email, `Created account with role ${role}`);
    res.status(201).json({ user: serializeUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account already uses this email address' });
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const updateUserDetails = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { userId } = req.params;
    if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid user ID' });
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const { name, email, specialization, subjects } = req.body || {};
    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 242) {
        return res.status(400).json({ message: 'Name must contain between 2 and 242 characters' });
      }
      user.name = name.trim();
    }
    if (email !== undefined) {
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ message: 'Enter a valid email address' });
      }
      user.email = email.trim().toLowerCase();
    }
    if (specialization !== undefined) {
      if (typeof specialization !== 'string' || specialization.length > 160) {
        return res.status(400).json({ message: 'Specialization must be 160 characters or fewer' });
      }
      user.profile.specialization = specialization.trim();
    }
    if (subjects !== undefined) {
      if (!Array.isArray(subjects) || subjects.length > 50 || subjects.some((subject) => typeof subject !== 'string' || subject.length > 80)) {
        return res.status(400).json({ message: 'Subjects must be a list of up to 50 valid names' });
      }
      user.profile.subjects = subjects.map((subject) => subject.trim()).filter(Boolean);
    }
    if (name === undefined && email === undefined && specialization === undefined && subjects === undefined) {
      return res.status(400).json({ message: 'Provide account details to update' });
    }
    await user.save();
    await recordAudit(req.user, 'user.updated', 'user', user._id, user.email, 'Updated account name or email');
    res.json({ user: serializeUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account already uses this email address' });
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const getDashboardMetrics = async (req, res, next) => {
  try {
    const [
      usersTotal,
      usersActive,
      usersSuspended,
      usersByRole,
      coursesTotal,
      coursesPublished,
      coursesArchived,
      enrollmentsTotal,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isActive: { $ne: false } }),
      User.countDocuments({ isActive: false }),
      User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]),
      Course.countDocuments(),
      Course.countDocuments({ status: { $ne: 'archived' } }),
      Course.countDocuments({ status: 'archived' }),
      Enrollment.countDocuments(),
    ]);

    res.status(200).json({
      users: {
        total: usersTotal,
        active: usersActive,
        suspended: usersSuspended,
        byRole: Object.fromEntries(usersByRole.map(({ _id, count }) => [_id, count])),
      },
      courses: { total: coursesTotal, published: coursesPublished, archived: coursesArchived },
      enrollments: { total: enrollmentsTotal },
    });
  } catch (error) {
    next(error);
  }
};

const validateRoleChange = async (actor, target, role) => {
  if (!roles.includes(role)) return 'A valid account role is required';
  if (target._id.toString() === actor._id.toString()) {
    return 'You cannot change your own account role';
  }
  if (!isSuperAdmin(actor) && (!['student', 'instructor'].includes(role) ||
      ['admin', 'superadmin'].includes(target.role))) {
    return 'Only a Super Admin can assign or manage administrator accounts';
  }
  if (target.role === 'superadmin' && role !== 'superadmin') {
    const activeSuperAdmins = await User.countDocuments({
      role: 'superadmin',
      isActive: { $ne: false },
    });
    if (target.isActive !== false && activeSuperAdmins <= 1) {
      return 'The last active Super Admin cannot be demoted';
    }
  }
  if (role === 'student' &&
      await Course.exists({ instructor: target._id })) {
    return 'Reassign or remove this account’s courses before changing its role to student';
  }
  if (role !== 'instructor' && await SchoolClass.exists({ teacher: target._id })) {
    return 'Reassign this account’s school classes before changing it from instructor';
  }
  return null;
};

const applyRoleChange = async (actor, target, role) => {
  const previousRole = target.role;
  if (previousRole === role) return serializeUser(target);

  target.role = role;
  target.permissionOverrides = [];
  await target.save();
  await recordAudit(
    actor,
    'user.role_changed',
    'user',
    target._id,
    target.email,
    `Role changed from ${previousRole} to ${role}`,
  );
  return serializeUser(target);
};

const updateUserRole = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { role } = req.body;

    if (!isValidId(userId)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const validationError = await validateRoleChange(req.user, user, role);
    if (validationError) return res.status(400).json({ message: validationError });

    const updatedUser = await applyRoleChange(req.user, user, role);
    res.status(200).json({ user: updatedUser });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const bulkUpdateUserRoles = async (req, res, next) => {
  try {
    const { userIds, role } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0 || userIds.length > 100) {
      return res.status(400).json({ message: 'Select between 1 and 100 accounts' });
    }
    if (new Set(userIds).size !== userIds.length || userIds.some((id) => !isValidId(id))) {
      return res.status(400).json({ message: 'User IDs must be valid and unique' });
    }
    if (!roles.includes(role)) {
      return res.status(400).json({ message: 'A valid account role is required' });
    }

    const users = await User.find({ _id: { $in: userIds } });
    if (users.length !== userIds.length) {
      return res.status(404).json({ message: 'One or more accounts were not found' });
    }

    for (const user of users) {
      const validationError = await validateRoleChange(req.user, user, role);
      if (validationError) return res.status(400).json({ message: `${user.email}: ${validationError}` });
    }

    const activeSuperAdmins = await User.countDocuments({
      role: 'superadmin',
      isActive: { $ne: false },
    });
    const activeSuperAdminsBeingDemoted = users.filter((user) =>
      user.role === 'superadmin' && user.isActive !== false && role !== 'superadmin'
    ).length;
    if (activeSuperAdmins - activeSuperAdminsBeingDemoted < 1) {
      return res.status(409).json({ message: 'Bulk role changes must leave at least one active Super Admin' });
    }

    const updatedUsers = [];
    for (const user of users) {
      if (user.role === role) continue;
      try {
        updatedUsers.push(await applyRoleChange(req.user, user, role));
      } catch (error) {
        return res.status(500).json({
          message: `Role changes were applied to ${updatedUsers.length} account(s) before an error: ${error.message}`,
          updatedUsers,
        });
      }
    }
    res.status(200).json({ users: updatedUsers, updatedCount: updatedUsers.length });
  } catch (error) {
    next(error);
  }
};

const updateUserStatus = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { userId } = req.params;
    const { isActive } = req.body;
    if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid user ID' });
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be true or false' });
    }
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot suspend your own account' });
    }
    if (user.isActive === isActive) return res.status(200).json({ user: serializeUser(user) });

    if (!isActive && user.role === 'superadmin' && user.isActive !== false) {
      const activeSuperAdmins = await User.countDocuments({
        role: 'superadmin',
        isActive: { $ne: false },
      });
      if (activeSuperAdmins <= 1) {
        return res.status(409).json({ message: 'The last active Super Admin cannot be suspended' });
      }
    }

    user.isActive = isActive;
    await user.save();
    await recordAudit(
      req.user,
      isActive ? 'user.reactivated' : 'user.suspended',
      'user',
      user._id,
      user.email,
      `Account status changed to ${isActive ? 'active' : 'suspended'}`,
    );
    res.status(200).json({ user: serializeUser(user) });
  } catch (error) {
    next(error);
  }
};

const deleteUser = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { userId } = req.params;
    if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid user ID' });
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot delete your own account' });
    }

    if (await Course.exists({ instructor: user._id })) {
      return res.status(409).json({
        message: 'This account owns courses. Reassign or remove those courses before deleting the account.',
      });
    }
    if (await SchoolClass.exists({ teacher: user._id })) {
      return res.status(409).json({
        message: 'Reassign this account’s school classes before deleting the teacher account.',
      });
    }
    if (user.role === 'superadmin') {
      const [superAdminCount, activeSuperAdminCount] = await Promise.all([
        User.countDocuments({ role: 'superadmin' }),
        User.countDocuments({ role: 'superadmin', isActive: { $ne: false } }),
      ]);
      if (
        superAdminCount <= 1 ||
        (user.isActive !== false && activeSuperAdminCount <= 1)
      ) {
        return res.status(409).json({ message: 'The last active Super Admin account cannot be deleted' });
      }
    }

    let deletedEnrollments = 0;
    if (user.role === 'student') {
      const result = await Enrollment.deleteMany({ student: user._id });
      deletedEnrollments = result.deletedCount;
      await removeStudentLearningData(user._id);
    }
    await user.deleteOne();
    await recordAudit(
      req.user,
      'user.deleted',
      'user',
      user._id,
      user.email,
      `Account deleted; ${deletedEnrollments} enrollment(s) and progress record(s) removed`,
    );
    res.status(200).json({ message: 'Account permanently deleted', deletedEnrollments });
  } catch (error) {
    next(error);
  }
};

const resetUserTwoFactor = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { userId } = req.params;
    if (!isValidId(userId)) return res.status(400).json({ message: 'Invalid user ID' });
    if (userId === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot reset your own two-factor authentication' });
    }

    const user = await User.findById(userId).select(
      '+twoFactorTotpSecret +twoFactorPendingTotpSecret +twoFactorEmailCodeHash ' +
      '+twoFactorEmailCodeExpiresAt +twoFactorEmailCodePurpose +twoFactorEmailCodeAttempts ' +
      '+twoFactorEmailLastSentAt +twoFactorChallengeId +twoFactorChallengePurpose ' +
      '+twoFactorChallengeAttempts +twoFactorLastTotpStep +twoFactorChallengeExpiresAt'
    );
    if (!user) return res.status(404).json({ message: 'User not found' });

    user.twoFactorMethods = [];
    user.twoFactorSetupRequired = true;
    user.twoFactorTotpSecret = '';
    user.twoFactorPendingTotpSecret = '';
    user.twoFactorLastTotpStep = 0;
    user.twoFactorEmailCodeHash = '';
    user.twoFactorEmailCodeExpiresAt = null;
    user.twoFactorEmailCodePurpose = null;
    user.twoFactorEmailCodeAttempts = 0;
    user.twoFactorEmailLastSentAt = null;
    user.twoFactorChallengeId = '';
    user.twoFactorChallengeAttempts = 0;
    user.twoFactorChallengePurpose = null;
    user.twoFactorChallengeExpiresAt = null;
    await user.save();
    await recordAudit(
      req.user,
      'user.two_factor_reset',
      'user',
      user._id,
      user.email,
      'Two-factor methods cleared; user must enroll again at next login.'
    );
    return res.status(200).json({
      message: `Two-factor authentication was reset for ${user.email}. They must enroll again at next login.`,
      user: serializeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

const listCourses = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { page, limit, skip } = getPagination(req.query);
    const filter = {};
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ title: expression }, { description: expression }];
    }
    if (req.query.status === 'published') filter.status = { $ne: 'archived' };
    if (req.query.status === 'archived') filter.status = 'archived';
    if (req.query.status && !['all', 'published', 'archived'].includes(req.query.status)) {
      return res.status(400).json({ message: 'A valid course status is required' });
    }

    const [courses, total] = await Promise.all([
      Course.find(filter)
        .populate('instructor', 'name email')
        .sort({ updatedAt: -1 })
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

const updateCourse = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { courseId } = req.params;
    if (!isValidId(courseId)) return res.status(400).json({ message: 'Invalid course ID' });

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    const allowedFields = ['title', 'thumbnail', 'thumbnailOrientation', 'status'];
    const accessType = req.body.accessType !== undefined ? req.body.accessType : course.accessType;
    const priceKes = accessType === 'free'
      ? 0
      : req.body.priceKes !== undefined ? req.body.priceKes : course.priceKes;
    const subscriptionDays = req.body.subscriptionDays !== undefined
      ? req.body.subscriptionDays
      : course.subscriptionDays;
    if (!['free', 'one_time', 'subscription'].includes(accessType)) {
      return res.status(400).json({ message: 'Select a valid course access type' });
    }
    if (accessType !== 'free' && (!Number.isInteger(priceKes) || priceKes < 1)) {
      return res.status(400).json({ message: 'Paid courses need a whole-number price in KES' });
    }
    if (
      accessType === 'subscription' &&
      (!Number.isInteger(subscriptionDays) || subscriptionDays < 1 || subscriptionDays > 3650)
    ) {
      return res.status(400).json({ message: 'Subscription term must be 1 to 3,650 whole days' });
    }
    const changes = [];
    if (req.body.description !== undefined) {
      const description = sanitizeRichText(req.body.description);
      const descriptionLength = getRichTextPlainText(description).trim().length;
      if (descriptionLength < 10 || descriptionLength > 3000) {
        return res.status(400).json({ message: 'Course description must be between 10 and 3,000 characters' });
      }
      if (course.description !== description) {
        course.description = description;
        changes.push('description');
      }
    }
    for (const field of allowedFields) {
      if (req.body[field] === undefined || course[field] === req.body[field]) continue;
      course[field] = req.body[field];
      changes.push(field);
    }
    for (const [field, value] of Object.entries({
      accessType,
      priceKes,
      subscriptionDays,
    })) {
      if (course[field] === value) continue;
      course[field] = value;
      changes.push(field);
    }
    if (req.body.instructorId !== undefined) {
      if (!isValidId(req.body.instructorId)) {
        return res.status(400).json({ message: 'A valid instructor ID is required' });
      }
      if (course.instructor.toString() !== req.body.instructorId) {
        const instructor = await User.findOne({
          _id: req.body.instructorId,
          role: 'instructor',
          isActive: { $ne: false },
        });
        if (!instructor) {
          return res.status(400).json({ message: 'Select an active instructor account' });
        }
        course.instructor = instructor._id;
        changes.push('instructor');
      }
    }
    if (!changes.length) return res.status(200).json({ course });

    await course.save();
    await recordAudit(
      req.user,
      'course.updated',
      'course',
      course._id,
      course.title,
      `Updated ${changes.join(', ')}`,
    );
    await course.populate('instructor', 'name email');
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
    if (!requireSuperAdmin(req, res)) return;
    const { courseId } = req.params;
    if (!isValidId(courseId)) return res.status(400).json({ message: 'Invalid course ID' });

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ message: 'Course not found' });
    const result = await Enrollment.deleteMany({ course: course._id });
    await course.deleteOne();
    await removeCourseLearningData(course._id);
    await recordAudit(
      req.user,
      'course.deleted',
      'course',
      course._id,
      course.title,
      `Course deleted; ${result.deletedCount} enrollment(s) and progress record(s) removed`,
    );
    res.status(200).json({ message: 'Course permanently deleted', deletedEnrollments: result.deletedCount });
  } catch (error) {
    next(error);
  }
};

const listEnrollments = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { page, limit, skip } = getPagination(req.query);
    const filter = {};
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      const [studentIds, courseIds] = await Promise.all([
        User.distinct('_id', { name: expression }),
        Course.distinct('_id', { title: expression }),
      ]);
      const matchingStudents = await User.distinct('_id', { email: expression });
      const ids = [...studentIds, ...matchingStudents];
      filter.$or = [
        { student: { $in: ids } },
        { course: { $in: courseIds } },
      ];
      if (!ids.length && !courseIds.length) filter._id = { $exists: false };
    }

    const [enrollments, total] = await Promise.all([
      Enrollment.find(filter)
        .populate('student', 'name email role isActive')
        .populate('course', 'title status')
        .sort({ enrolledAt: -1 })
        .skip(skip)
        .limit(limit),
      Enrollment.countDocuments(filter),
    ]);
    res.status(200).json({
      enrollments,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
};

const createEnrollment = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { studentId, courseId } = req.body;
    if (!isValidId(studentId) || !isValidId(courseId)) {
      return res.status(400).json({ message: 'A valid student and course are required' });
    }
    const [student, course] = await Promise.all([
      User.findById(studentId),
      Course.findById(courseId),
    ]);
    if (!student || student.role !== 'student') {
      return res.status(400).json({ message: 'Select an existing student account' });
    }
    if (!student.isActive) return res.status(409).json({ message: 'Suspended accounts cannot be enrolled' });
    if (!course) return res.status(404).json({ message: 'Course not found' });
    if (course.status === 'archived') {
      return res.status(409).json({ message: 'Archived courses cannot accept enrollments' });
    }

    const enrollment = await Enrollment.create({ student: student._id, course: course._id });
    await recordAudit(
      req.user,
      'enrollment.created',
      'enrollment',
      enrollment._id,
      `${student.email} → ${course.title}`,
      'Enrollment created by Super Admin',
    );
    await enrollment.populate('student', 'name email role isActive');
    await enrollment.populate('course', 'title status');
    res.status(201).json({ enrollment });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This student is already enrolled in the course' });
    }
    next(error);
  }
};

const deleteEnrollment = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { enrollmentId } = req.params;
    if (!isValidId(enrollmentId)) return res.status(400).json({ message: 'Invalid enrollment ID' });

    const enrollment = await Enrollment.findById(enrollmentId)
      .populate('student', 'name email')
      .populate('course', 'title');
    if (!enrollment) return res.status(404).json({ message: 'Enrollment not found' });
    const entityName = `${enrollment.student?.email || 'Unknown student'} → ${enrollment.course?.title || 'Unknown course'}`;
    await enrollment.deleteOne();
    await recordAudit(
      req.user,
      'enrollment.deleted',
      'enrollment',
      enrollment._id,
      entityName,
      'Enrollment and progress removed by Super Admin',
    );
    res.status(200).json({ message: 'Enrollment removed' });
  } catch (error) {
    next(error);
  }
};

const updateEnrollment = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { enrollmentId } = req.params;
    if (!isValidId(enrollmentId)) return res.status(400).json({ message: 'Invalid enrollment ID' });
    const enrollment = await Enrollment.findById(enrollmentId);
    if (!enrollment) return res.status(404).json({ message: 'Enrollment not found' });
    const { studentId, courseId, accessType, accessExpiresAt, progress } = req.body || {};
    if (studentId !== undefined) {
      if (!isValidId(studentId)) return res.status(400).json({ message: 'Select a valid student account' });
      const student = await User.findById(studentId).select('role');
      if (!student || student.role !== 'student') return res.status(400).json({ message: 'Select an existing student account' });
      enrollment.student = student._id;
    }
    if (courseId !== undefined) {
      if (!isValidId(courseId)) return res.status(400).json({ message: 'Select a valid course' });
      if (!await Course.exists({ _id: courseId })) return res.status(404).json({ message: 'Course not found' });
      enrollment.course = courseId;
    }
    if (accessType !== undefined) {
      if (!['free', 'one_time', 'subscription'].includes(accessType)) {
        return res.status(400).json({ message: 'Select a valid access type' });
      }
      enrollment.accessType = accessType;
    }
    if (accessExpiresAt !== undefined) {
      const date = accessExpiresAt === null || accessExpiresAt === '' ? null : new Date(accessExpiresAt);
      if (date && Number.isNaN(date.getTime())) return res.status(400).json({ message: 'Enter a valid access expiration date' });
      enrollment.accessExpiresAt = date;
    }
    if (progress !== undefined) {
      const numericProgress = Number(progress);
      if (!Number.isFinite(numericProgress) || numericProgress < 0 || numericProgress > 100) {
        return res.status(400).json({ message: 'Progress must be between 0 and 100' });
      }
      enrollment.progress = numericProgress;
    }
    await enrollment.save();
    await enrollment.populate('student', 'name email role isActive');
    await enrollment.populate('course', 'title status');
    await recordAudit(
      req.user,
      'enrollment.updated',
      'enrollment',
      enrollment._id,
      `${enrollment.student?.email || 'student'} → ${enrollment.course?.title || 'course'}`,
      'Updated enrollment details',
    );
    res.json({ enrollment });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This student is already enrolled in the course' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: Object.values(error.errors)[0].message });
    next(error);
  }
};

const listAuditLogs = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { page, limit, skip } = getPagination(req.query, 50);
    const filter = auditDateFilter(req.query);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      const expression = new RegExp(escapeRegex(search), 'i');
      filter.$or = [
        { actorName: expression },
        { actorEmail: expression },
        { action: expression },
        { entityName: expression },
        { details: expression },
      ];
    }
    if (req.query.entityType && req.query.entityType !== 'all') {
      if (!['user', 'course', 'enrollment'].includes(req.query.entityType)) {
        return res.status(400).json({ message: 'A valid audit entity type is required' });
      }
      filter.entityType = req.query.entityType;
    }
    const [logs, total] = await Promise.all([
      AdminAuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      AdminAuditLog.countDocuments(filter),
    ]);
    res.status(200).json({
      logs,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
