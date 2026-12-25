const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { hasPermission } = require('../services/permissionService');
const { permissionByKey } = require('../utils/permissionCatalog');

const protect = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Not authorized, token missing' });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: 'Authentication is not configured' });
    }

    const token = authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.purpose) {
      return res.status(401).json({ message: 'Complete two-factor verification before continuing' });
    }
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ message: 'Not authorized, user no longer exists' });
    }
    if (!user.isActive) {
      return res.status(401).json({ message: 'This account has been suspended' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Not authorized, invalid or expired token' });
    }
    next(error);
  }
};

const authorize = (...roles) => (req, res, next) => {
  const allowed = req.user && (
    req.user.role === 'superadmin' ||
    roles.includes(req.user.role) ||
    (roles.includes('admin') && req.user.role === 'superadmin') ||
    (roles.includes('instructor') && ['admin', 'superadmin'].includes(req.user.role))
  );
  if (!allowed) {
    return res.status(403).json({ message: 'Access denied for this role' });
  }
  next();
};

const requireSuperAdmin = (req, res, next) => {
  if (req.user?.role === 'superadmin') return next();
  return res.status(403).json({ message: 'Only a Super Admin can manage application branding' });
};

const administratorOnly = (req, res, next) => {
  if (req.user?.role === 'admin' || req.user?.role === 'superadmin') return next();
  return res.status(403).json({ message: 'Only administrators can manage table data' });
};

const requirePermission = (permission) => {
  if (!permissionByKey.has(permission)) {
    throw new Error(`Unknown permission middleware key: ${permission}`);
  }
  return async (req, res, next) => {
    try {
      const user = req.user || req.twoFactorUser;
      if (!user) return res.status(401).json({ message: 'Not authorized' });
      if (await hasPermission(user, permission)) return next();
      return res.status(403).json({ message: 'This action is disabled for your role or account' });
    } catch (error) {
      return next(error);
    }
  };
};

module.exports = { protect, authorize, requirePermission, requireSuperAdmin, administratorOnly };
