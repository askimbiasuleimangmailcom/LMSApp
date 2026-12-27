const { hasPermission } = require('../services/permissionService');
const { permissionByKey } = require('../utils/permissionCatalog');

const requireAIActionPermission = async (req, res, next) => {
  const permission = typeof req.body?.action === 'string'
    ? `ai.feature.${req.body.action}`
    : '';
  if (!permissionByKey.has(permission)) return next();

  try {
    if (await hasPermission(req.user, permission)) return next();
    return res.status(403).json({ message: 'This AI feature has been disabled for your account' });
  } catch (error) {
    return next(error);
  }
};

module.exports = requireAIActionPermission;
