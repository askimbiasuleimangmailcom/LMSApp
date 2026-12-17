const RolePermission = require('../models/RolePermission');
const {
  getRoleDefaults,
  permissionByKey,
  resolveRolePermissions,
  resolveUserPermissions,
} = require('../utils/permissionCatalog');

const getStoredRolePermissions = async (role) => {
  const saved = await RolePermission.findOne({ role }).lean();
  return resolveRolePermissions(role, saved?.permissions);
};

const getEffectivePermissions = async (user) => {
  const rolePermissions = await getStoredRolePermissions(user.role);
  if (user.role === 'superadmin') return rolePermissions;
  return resolveUserPermissions(user.role, rolePermissions, user.permissionOverrides);
};

const hasPermission = async (user, permission) => {
  if (!permissionByKey.has(permission)) {
    throw new Error(`Unknown permission: ${permission}`);
  }
  if (user.role === 'superadmin') return true;
  if (permission === 'account.security.manage' && user.twoFactorSetupRequired) return true;
  if (!permissionByKey.get(permission).roles.includes(user.role)) return false;
  const permissions = await getEffectivePermissions(user);
  return permissions[permission] === true;
};

module.exports = {
  getEffectivePermissions,
  getStoredRolePermissions,
  hasPermission,
  getRoleDefaults,
};
