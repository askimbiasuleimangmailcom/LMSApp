const test = require('node:test');
const assert = require('node:assert/strict');
const RolePermission = require('../models/RolePermission');
const { authorize, requirePermission, requireSuperAdmin } = require('../middleware/authMiddleware');

const invoke = async (middleware, user) => {
  const response = {
    statusCode: 200,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let continued = false;
  await middleware({ user }, response, () => { continued = true; });
  return { ...response, continued };
};

test('permission middleware applies role defaults and account overrides', async (t) => {
  const originalFindOne = RolePermission.findOne;
  let savedPermissions = { 'courses.create': false };
  RolePermission.findOne = () => ({ lean: async () => ({ permissions: savedPermissions }) });
  t.after(() => { RolePermission.findOne = originalFindOne; });

  const middleware = requirePermission('courses.create');
  const instructor = { role: 'instructor', permissionOverrides: new Map() };
  const denied = await invoke(middleware, instructor);
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.continued, false);

  instructor.permissionOverrides.set('courses.create', true);
  const allowed = await invoke(middleware, instructor);
  assert.equal(allowed.continued, true);

  savedPermissions = { 'courses.create': true };
  instructor.permissionOverrides.set('courses.create', false);
  const accountDenied = await invoke(middleware, instructor);
  assert.equal(accountDenied.statusCode, 403);
  assert.equal(accountDenied.continued, false);
});

test('permission middleware never crosses the assigned role ceiling', async () => {
  const result = await invoke(
    requirePermission('courses.create'),
    { role: 'student', permissionOverrides: new Map([['courses.create', true]]) },
  );
  assert.equal(result.statusCode, 403);
  assert.equal(result.continued, false);
});

test('permission middleware grants Super Admin every catalog permission', async () => {
  const result = await invoke(
    requirePermission('enrollments.create'),
    { role: 'superadmin', permissionOverrides: new Map() },
  );
  assert.equal(result.continued, true);
});

test('role authorization allows Super Admin across role-specific routes', () => {
  let continued = false;
  const middleware = authorize('student');
  middleware(
    { user: { role: 'superadmin' } },
    { status() { return this; }, json() {} },
    () => { continued = true; },
  );
  assert.equal(continued, true);
});

test('branding permissions are restricted to Super Admin accounts', async () => {
  const subAdmin = await invoke(requireSuperAdmin, { role: 'admin' });
  const superAdmin = await invoke(requireSuperAdmin, { role: 'superadmin' });

  assert.equal(subAdmin.statusCode, 403);
  assert.equal(subAdmin.continued, false);
  assert.equal(superAdmin.continued, true);
});
