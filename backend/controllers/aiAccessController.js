const User = require('../models/User');
const SchoolClass = require('../models/SchoolClass');
const SchoolStudent = require('../models/SchoolStudent');
const AdminAuditLog = require('../models/AdminAuditLog');
const { permissionCatalog, toPlainPermissions } = require('../utils/permissionCatalog');
const { getEffectivePermissions, getStoredRolePermissions } = require('../services/permissionService');

const managedPermissionKeys = permissionCatalog
  .filter(({ key }) => key === 'ai.generate' || key.startsWith('ai.feature.'))
  .map(({ key }) => key);
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getInstructorClassIds = async (user) => {
  const classes = await SchoolClass.find({ teacher: user._id }).select('_id').lean();
  return classes.map(({ _id }) => _id);
};

const canManageUser = async (actor, target) => {
  if (!target || target.role === 'superadmin' || target._id.toString() === actor._id.toString()) return false;
  if (actor.role === 'admin') return ['student', 'instructor'].includes(target.role);
  if (actor.role !== 'instructor' || target.role !== 'student') return false;

  const classIds = await getInstructorClassIds(actor);
  if (!classIds.length) return false;
  const admissionNumbers = [target.profile?.admissionNumber, target.profile?.studentId]
    .filter(Boolean)
    .map((value) => value.toUpperCase());
  const records = await SchoolStudent.find({
    class: { $in: classIds },
    isActive: true,
    $or: [
      { user: target._id },
      ...(admissionNumbers.length ? [{ admissionNumber: { $in: admissionNumbers } }] : []),
    ],
  }).select('_id').limit(1).lean();
  return records.length > 0;
};

const listManagedUsers = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter = { isActive: true };
    if (req.user.role === 'admin') {
      filter.role = { $in: ['student', 'instructor'] };
    } else {
      const classIds = await getInstructorClassIds(req.user);
      if (!classIds.length) return res.status(200).json({ users: [] });
      const students = await SchoolStudent.find({ class: { $in: classIds }, isActive: true })
        .select('user admissionNumber').lean();
      const userIds = students.map(({ user }) => user).filter(Boolean);
      const admissionNumbers = students.map(({ admissionNumber }) => admissionNumber).filter(Boolean);
      if (!userIds.length && !admissionNumbers.length) return res.status(200).json({ users: [] });
      filter.role = 'student';
      filter.$or = [
        { _id: { $in: userIds } },
        { 'profile.admissionNumber': { $in: admissionNumbers } },
        { 'profile.studentId': { $in: admissionNumbers } },
      ];
    }

    if (search) {
      const match = new RegExp(escapeRegex(search), 'i');
      const searchFilter = { $or: [{ name: match }, { email: match }] };
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, searchFilter];
        delete filter.$or;
      } else {
        filter.$or = searchFilter.$or;
      }
    }
    const users = await User.find(filter)
      .select('name email role profile.firstName profile.lastName')
      .sort({ name: 1 }).limit(50).lean();
    return res.status(200).json({ users });
  } catch (error) {
    return next(error);
  }
};

const getUserAIAccess = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || !await canManageUser(req.user, user)) {
      return res.status(404).json({ message: 'A manageable account was not found' });
    }
    const [roleDefaults, effectivePermissions] = await Promise.all([
      getStoredRolePermissions(user.role),
      getEffectivePermissions(user),
    ]);
    const allowedKeys = managedPermissionKeys.filter((key) =>
      permissionCatalog.find((permission) => permission.key === key)?.roles.includes(user.role)
    );
    const overrides = toPlainPermissions(user.permissionOverrides);
    return res.status(200).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role },
      permissions: Object.fromEntries(allowedKeys.map((key) => [key, effectivePermissions[key] === true])),
      roleDefaults: Object.fromEntries(allowedKeys.map((key) => [key, roleDefaults[key] === true])),
      overrides: Object.fromEntries(allowedKeys.filter((key) => typeof overrides[key] === 'boolean')
        .map((key) => [key, overrides[key]])),
    });
  } catch (error) {
    return next(error);
  }
};

const saveUserAIAccess = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user || !await canManageUser(req.user, user)) {
      return res.status(404).json({ message: 'A manageable account was not found' });
    }
    const permissions = req.body?.permissions;
    if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions) ||
        !Object.keys(permissions).length) {
      return res.status(400).json({ message: 'Select at least one AI setting to update' });
    }
    const roleDefaults = await getStoredRolePermissions(user.role);
    const accountOverrides = toPlainPermissions(user.permissionOverrides);
    const allowedKeys = managedPermissionKeys.filter((key) =>
      permissionCatalog.find((permission) => permission.key === key)?.roles.includes(user.role)
    );
    for (const [key, allowed] of Object.entries(permissions)) {
      if (!allowedKeys.includes(key)) {
        return res.status(400).json({ message: `This account cannot use the ${key} AI setting` });
      }
      if (allowed !== true && allowed !== false && allowed !== null) {
        return res.status(400).json({ message: `AI setting ${key} must be true, false, or null` });
      }
      if (allowed === true && roleDefaults[key] !== true) {
        return res.status(403).json({ message: `A Super Admin has disabled ${key} for this role` });
      }
    }

    for (const [key, allowed] of Object.entries(permissions)) {
      if (allowed === null) {
        user.permissionOverrides = user.permissionOverrides.filter((item) => item.key !== key);
      } else {
        const existing = user.permissionOverrides.find((item) => item.key === key);
        if (existing) existing.allowed = allowed;
        else user.permissionOverrides.push({ key, allowed });
      }
    }
    await user.save();
    await AdminAuditLog.create({
      actorId: req.user._id,
      actorName: req.user.name,
      actorEmail: req.user.email,
      action: 'ai.permissions.updated',
      entityType: 'user',
      entityId: user._id.toString(),
      entityName: user.email,
      details: `Updated ${Object.keys(permissions).length} AI permission(s)`,
    });
    const effectivePermissions = await getEffectivePermissions(user);
    const updatedOverrides = toPlainPermissions(user.permissionOverrides);
    return res.status(200).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role },
      permissions: Object.fromEntries(allowedKeys.map((key) => [key, effectivePermissions[key] === true])),
      roleDefaults: Object.fromEntries(allowedKeys.map((key) => [key, roleDefaults[key] === true])),
      overrides: Object.fromEntries(allowedKeys.filter((key) => typeof updatedOverrides[key] === 'boolean')
        .map((key) => [key, updatedOverrides[key]])),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { getUserAIAccess, listManagedUsers, saveUserAIAccess };
