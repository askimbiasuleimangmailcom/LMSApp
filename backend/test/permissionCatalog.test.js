const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getRoleDefaults,
  resolveRolePermissions,
  resolveUserPermissions,
} = require('../utils/permissionCatalog');
const RolePermission = require('../models/RolePermission');
const User = require('../models/User');

test('role defaults preserve the student and instructor access ceiling', () => {
  const student = getRoleDefaults('student');
  const instructor = getRoleDefaults('instructor');

  assert.equal(student['enrollments.create'], true);
  assert.equal(student['courses.create'], false);
  assert.equal(instructor['courses.create'], true);
  assert.equal(instructor['admin.users.read'], false);
});

test('announcement publishing is available to permitted staff but not students', () => {
  const student = getRoleDefaults('student');
  const instructor = getRoleDefaults('instructor');
  const admin = getRoleDefaults('admin');

  assert.equal(student['announcements.read'], true);
  assert.equal(student['announcements.create'], false);
  assert.equal(instructor['announcements.create'], true);
  assert.equal(instructor['announcements.audience.all'], true);
  assert.equal(admin['announcements.manage'], true);
});

test('school timetable permissions allow students to view and assigned staff to manage', () => {
  const student = getRoleDefaults('student');
  const instructor = getRoleDefaults('instructor');
  const admin = getRoleDefaults('admin');
  const superadmin = getRoleDefaults('superadmin');

  assert.equal(student['school.timetable.read'], true);
  assert.equal(student['school.timetable.manage'], false);
  assert.equal(instructor['school.timetable.manage'], true);
  assert.equal(admin['school.timetable.manage'], true);
  assert.equal(superadmin['school.timetable.manage'], true);
});

test('personal timetable permissions are limited to student accounts by default', () => {
  const student = getRoleDefaults('student');
  const instructor = getRoleDefaults('instructor');
  const admin = getRoleDefaults('admin');

  assert.equal(student['school.personal-timetable.read'], true);
  assert.equal(student['school.personal-timetable.manage'], true);
  assert.equal(instructor['school.personal-timetable.manage'], false);
  assert.equal(admin['school.personal-timetable.manage'], false);
});

test('live LMS record access is disabled by default and can be enabled by Super Admin per staff role', () => {
  const instructor = getRoleDefaults('instructor');
  const admin = getRoleDefaults('admin');
  const enabledInstructor = resolveRolePermissions('instructor', { 'ai.live_data.read': true });

  assert.equal(instructor['ai.live_data.read'], false);
  assert.equal(admin['ai.live_data.read'], false);
  assert.equal(enabledInstructor['ai.live_data.read'], true);
});

test('Super Admin has every catalog permission and cannot be restricted by saved settings', () => {
  const permissions = getRoleDefaults('superadmin');
  const savedPermissions = Object.fromEntries(
    Object.keys(permissions).map((key) => [key, false])
  );
  const effective = resolveRolePermissions('superadmin', savedPermissions);

  assert.ok(Object.values(permissions).every(Boolean));
  assert.ok(Object.values(effective).every(Boolean));
});

test('role settings can disable and restore only capabilities within that role', () => {
  const settings = resolveRolePermissions('student', {
    'learning.discussions.create': false,
    'courses.create': true,
    'unknown.permission': true,
  });

  assert.equal(settings['learning.discussions.create'], false);
  assert.equal(settings['courses.create'], false);
  assert.equal(settings['unknown.permission'], undefined);
});

test('account overrides take precedence inside the role ceiling only', () => {
  const effective = resolveUserPermissions(
    'student',
    { 'learning.discussions.create': false },
    {
      'learning.discussions.create': true,
      'courses.create': true,
    }
  );

  assert.equal(effective['learning.discussions.create'], true);
  assert.equal(effective['courses.create'], false);
});

test('permission documents store dotted action keys safely as array entries', () => {
  const updatedBy = new User({ name: 'Super Admin', email: 'admin@example.com', password: 'password123' })._id;
  const roleSettings = new RolePermission({
    role: 'student',
    updatedBy,
    permissions: [{ key: 'learning.discussions.create', allowed: false }],
  });
  const account = new User({
    name: 'Student',
    email: 'student@example.com',
    password: 'password123',
    permissionOverrides: [{ key: 'learning.discussions.create', allowed: true }],
  });

  assert.equal(roleSettings.permissions[0].key, 'learning.discussions.create');
  assert.equal(account.permissionOverrides[0].key, 'learning.discussions.create');
});
