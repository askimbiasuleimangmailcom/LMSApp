const User = require('../models/User');
const RolePermission = require('../models/RolePermission');
const AdminAuditLog = require('../models/AdminAuditLog');
const { permissionCatalog, permissionByKey, configurableRoles, toPlainPermissions } = require('../utils/permissionCatalog');
const { getEffectivePermissions, getStoredRolePermissions } = require('../services/permissionService');

const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(id);
const isSuperAdmin = (user) => user.role === 'superadmin';

const requireSuperAdmin = (req, res) => {
  if (isSuperAdmin(req.user)) return true;
  res.status(403).json({ message: 'Only a Super Admin can manage permissions' });
  return false;
};

const recordPermissionAudit = (actor, entityType, entityId, entityName, details) =>
  AdminAuditLog.create({
    actorId: actor._id,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'permissions.updated',
    entityType,
    entityId: String(entityId),
    entityName,
    details,
  });

const validatePermissionChanges = (role, permissions) => {
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) {
    return 'Permissions must be an object of permission keys and boolean values';
  }
  const entries = Object.entries(permissions);
  if (!entries.length) return 'At least one permission must be provided';
  for (const [key, allowed] of entries) {
    const definition = permissionByKey.get(key);
    if (!definition) return `Unknown permission: ${key}`;
    if (!definition.roles.includes(role)) {
      return `The ${role} role cannot be granted ${key}`;
    }
    if (typeof allowed !== 'boolean' && allowed !== null) {
      return `Permission ${key} must be true, false, or null`;
    }
  }
  return null;
};

const updateRolePermissions = async (role, permissions, actor) => {
  let settings = await RolePermission.findOne({ role });
  if (!settings) settings = new RolePermission({ role, updatedBy: actor._id });
  const savedPermissions = new Map(
    (settings.permissions || []).map(({ key, allowed }) => [key, allowed])
  );
  for (const [key, allowed] of Object.entries(permissions)) {
    if (allowed === null) savedPermissions.delete(key);
    else savedPermissions.set(key, allowed);
  }
  settings.permissions = Array.from(savedPermissions, ([key, allowed]) => ({ key, allowed }));
  settings.updatedBy = actor._id;
  await settings.save();
  return getStoredRolePermissions(role);
};

const getRolePermissionSettings = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const rolePermissions = {};
    for (const role of configurableRoles) {
      rolePermissions[role] = await getStoredRolePermissions(role);
    }
    res.status(200).json({ catalog: permissionCatalog, roles: rolePermissions });
  } catch (error) {
    next(error);
  }
};

const saveRolePermissionSettings = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    const { role } = req.params;
    if (!configurableRoles.includes(role)) {
      return res.status(400).json({ message: 'Only student, instructor, and Sub Admin permissions can be changed' });
    }
    const validationError = validatePermissionChanges(role, req.body?.permissions);
    if (validationError) return res.status(400).json({ message: validationError });

    const permissions = req.body.permissions;
    const updated = await updateRolePermissions(role, permissions, req.user);
    await recordPermissionAudit(
      req.user,
      'user',
      `role:${role}`,
      `${role} role defaults`,
      `Updated ${Object.keys(permissions).length} role permission(s)`
    );
    res.status(200).json({ role, permissions: updated });
  } catch (error) {
    next(error);
  }
};

const getAccountPermissionSettings = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    if (!isValidId(req.params.userId)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role === 'superadmin') {
      return res.status(403).json({ message: 'Super Admin accounts do not use permission overrides' });
    }

    const rolePermissions = await getStoredRolePermissions(user.role);
    const effectivePermissions = await getEffectivePermissions(user);
    const accountOverrides = toPlainPermissions(user.permissionOverrides);
    const overrides = Object.fromEntries(
      Object.entries(accountOverrides).filter(([key]) => permissionByKey.get(key)?.roles.includes(user.role))
    );
    res.status(200).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role },
      rolePermissions,
      effectivePermissions,
      overrides,
    });
  } catch (error) {
    next(error);
  }
};

const saveAccountPermissionSettings = async (req, res, next) => {
  try {
    if (!requireSuperAdmin(req, res)) return;
    if (!isValidId(req.params.userId)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role === 'superadmin') {
      return res.status(403).json({ message: 'Super Admin accounts do not use permission overrides' });
    }
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot set permission overrides for your own account' });
    }

    const overrides = req.body?.overrides;
    const validationError = validatePermissionChanges(user.role, overrides);
    if (validationError) return res.status(400).json({ message: validationError });

    for (const [key, allowed] of Object.entries(overrides)) {
      if (allowed === null) {
        user.permissionOverrides = user.permissionOverrides.filter((item) => item.key !== key);
      } else {
        const existing = user.permissionOverrides.find((item) => item.key === key);
        if (existing) existing.allowed = allowed;
        else user.permissionOverrides.push({ key, allowed });
      }
    }
    await user.save();
    await recordPermissionAudit(
      req.user,
      'user',
      user._id,
      user.email,
      `Updated ${Object.keys(overrides).length} account permission override(s)`
    );
    res.status(200).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role },
      overrides: toPlainPermissions(user.permissionOverrides),
      effectivePermissions: await getEffectivePermissions(user),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getRolePermissionSettings,
  saveRolePermissionSettings,
  getAccountPermissionSettings,
  saveAccountPermissionSettings,
};
