const permissionCatalog = [
  { key: 'account.profile.update', category: 'Account', label: 'Update profile', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'account.password.change', category: 'Account', label: 'Change password', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'account.security.read', category: 'Account', label: 'View security settings', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'account.security.manage', category: 'Account', label: 'Manage security settings', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'courses.list', category: 'Courses', label: 'Browse course list', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'courses.view', category: 'Courses', label: 'View course details', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'courses.create', category: 'Courses', label: 'Create courses', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.update', category: 'Courses', label: 'Update courses', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.delete', category: 'Courses', label: 'Delete courses', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.thumbnail.upload', category: 'Courses', label: 'Upload course thumbnails', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.lessons.create', category: 'Courses', label: 'Add lessons', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.lessons.update', category: 'Courses', label: 'Edit lessons', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.lessons.delete', category: 'Courses', label: 'Delete lessons', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'courses.lessons.reorder', category: 'Courses', label: 'Reorder lessons', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'enrollments.create', category: 'Enrollments', label: 'Enroll in courses', roles: ['student'] },
  { key: 'enrollments.mine.read', category: 'Enrollments', label: 'View own enrollments', roles: ['student'] },
  { key: 'enrollments.course.read', category: 'Enrollments', label: 'View course students', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.progress.complete', category: 'Learning', label: 'Mark lessons complete', roles: ['student'] },
  { key: 'learning.progress.read', category: 'Learning', label: 'View own course progress', roles: ['student'] },
  { key: 'payments.create', category: 'Payments', label: 'Start course payments', roles: ['student'] },
  { key: 'payments.status.read', category: 'Payments', label: 'View payment status', roles: ['student'] },
  { key: 'school.fees.pay', category: 'Payments', label: 'Pay school fees with M-PESA', roles: ['student'] },
  { key: 'learning.assignments.read', category: 'Learning tools', label: 'View assignments', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.assignments.create', category: 'Learning tools', label: 'Create assignments', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.assignments.update', category: 'Learning tools', label: 'Update assignments', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.assignments.delete', category: 'Learning tools', label: 'Delete assignments', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.assignments.submit', category: 'Learning tools', label: 'Submit assignments', roles: ['student'] },
  { key: 'learning.submissions.grade', category: 'Learning tools', label: 'Grade submissions', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.submissions.download', category: 'Learning tools', label: 'Download submissions', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.grades.read', category: 'Learning tools', label: 'View grades', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.discussions.read', category: 'Learning tools', label: 'View discussions', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.discussions.create', category: 'Learning tools', label: 'Post in discussions', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.discussions.update', category: 'Learning tools', label: 'Edit discussion posts', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.discussions.delete', category: 'Learning tools', label: 'Delete discussion posts', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.schedule.read', category: 'Learning tools', label: 'View course schedule', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.schedule.create', category: 'Learning tools', label: 'Create schedule events', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.schedule.update', category: 'Learning tools', label: 'Update schedule events', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.schedule.delete', category: 'Learning tools', label: 'Delete schedule events', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'school.timetable.read', category: 'School', label: 'View class timetables', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'school.timetable.manage', category: 'School', label: 'Manage class timetables', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'school.personal-timetable.read', category: 'School', label: 'View own personal timetable', roles: ['student'] },
  { key: 'school.personal-timetable.manage', category: 'School', label: 'Manage own personal timetable', roles: ['student'] },
  { key: 'learning.resources.read', category: 'Learning tools', label: 'View course resources', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'learning.resources.create', category: 'Learning tools', label: 'Create course resources', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.resources.update', category: 'Learning tools', label: 'Update course resources', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.resources.delete', category: 'Learning tools', label: 'Delete course resources', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'learning.resources.download', category: 'Learning tools', label: 'Download course resources', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'announcements.read', category: 'Announcements', label: 'Read announcements', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'announcements.create', category: 'Announcements', label: 'Publish announcements', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'announcements.manage', category: 'Announcements', label: 'Manage all announcements', roles: ['admin', 'superadmin'] },
  { key: 'announcements.audience.all', category: 'Announcements', label: 'Target everyone with announcements', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'announcements.audience.students', category: 'Announcements', label: 'Target students with announcements', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'announcements.audience.instructors', category: 'Announcements', label: 'Target instructors with announcements', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'announcements.audience.admins', category: 'Announcements', label: 'Target Sub Admins with announcements', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'ai.providers.read', category: 'AI tools', label: 'View AI providers', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'ai.conversations.read', category: 'AI tools', label: 'View own AI conversations', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'ai.conversations.delete', category: 'AI tools', label: 'Delete own AI conversations', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'ai.generate', category: 'AI tools', label: 'Use AI tools', roles: ['student', 'instructor', 'admin', 'superadmin'] },
  { key: 'ai.live_data.read', category: 'AI tools', label: 'Allow AI to use a bounded, read-only snapshot of live LMS records', roles: ['instructor', 'admin'], defaultAllowed: false },
  { key: 'ai.controls.manage', category: 'AI tools', label: 'Manage AI access for linked accounts', roles: ['instructor', 'admin'] },
  { key: 'ai.feature.tutor', category: 'AI features', label: 'AI course tutor', roles: ['student'] },
  { key: 'ai.feature.quiz', category: 'AI features', label: 'AI practice quizzes', roles: ['student'] },
  { key: 'ai.feature.summary', category: 'AI features', label: 'AI lesson summaries', roles: ['student'] },
  { key: 'ai.feature.recommendations', category: 'AI features', label: 'AI course recommendations', roles: ['student'] },
  { key: 'ai.feature.instructor_draft', category: 'AI features', label: 'AI instructor drafts', roles: ['instructor'] },
  { key: 'ai.feature.timetable_draft', category: 'AI features', label: 'AI timetable drafts', roles: ['instructor', 'admin', 'superadmin'] },
  { key: 'ai.feature.admin_assistant', category: 'AI features', label: 'AI admin assistant', roles: ['admin'] },
  { key: 'ai.feature.platform_assistant', category: 'AI features', label: 'AI platform assistant', roles: ['superadmin'] },
  { key: 'ai.history.read', category: 'AI tools', label: 'View student AI history', roles: ['admin', 'superadmin'] },
  { key: 'admin.metrics.read', category: 'Administration', label: 'View platform metrics', roles: ['admin', 'superadmin'] },
  { key: 'admin.users.read', category: 'Administration', label: 'View user accounts', roles: ['admin', 'superadmin'] },
  { key: 'admin.users.roles.update', category: 'Administration', label: 'Change student and instructor roles', roles: ['admin', 'superadmin'] },
];

const permissionByKey = new Map(permissionCatalog.map((permission) => [permission.key, permission]));
const configurableRoles = ['student', 'instructor', 'admin'];

const getRoleDefaults = (role) => Object.fromEntries(
  permissionCatalog.map(({ key, roles, defaultAllowed }) => [
    key,
    role === 'superadmin' || (roles.includes(role) && defaultAllowed !== false),
  ])
);

const toPlainPermissions = (permissions) => {
  if (permissions instanceof Map) return Object.fromEntries(permissions);
  if (Array.isArray(permissions)) {
    return Object.fromEntries(permissions.map(({ key, allowed }) => [key, allowed]));
  }
  if (permissions && typeof permissions.toObject === 'function') return permissions.toObject();
  return permissions && typeof permissions === 'object' ? permissions : {};
};

const resolveRolePermissions = (role, savedPermissions) => {
  const permissions = getRoleDefaults(role);
  if (role === 'superadmin') return permissions;
  const saved = toPlainPermissions(savedPermissions);
  for (const [key, allowed] of Object.entries(saved)) {
    const definition = permissionByKey.get(key);
    if (definition?.roles.includes(role) && typeof allowed === 'boolean') {
      permissions[key] = allowed;
    }
  }
  return permissions;
};

const resolveUserPermissions = (role, rolePermissions, overrides) => {
  const permissions = resolveRolePermissions(role, rolePermissions);
  if (role === 'superadmin') return permissions;
  const accountOverrides = toPlainPermissions(overrides);
  for (const [key, allowed] of Object.entries(accountOverrides)) {
    const definition = permissionByKey.get(key);
    if (definition?.roles.includes(role) && typeof allowed === 'boolean') {
      permissions[key] = allowed;
    }
  }
  return permissions;
};

module.exports = {
  configurableRoles,
  getRoleDefaults,
  permissionCatalog,
  permissionByKey,
  resolveRolePermissions,
  resolveUserPermissions,
  toPlainPermissions,
};
