const jwt = require('jsonwebtoken');
const User = require('../models/User');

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
    roles.includes(req.user.role) ||
    (roles.includes('admin') && req.user.role === 'superadmin') ||
    (roles.includes('instructor') && ['admin', 'superadmin'].includes(req.user.role))
  );
  if (!allowed) {
    return res.status(403).json({ message: 'Access denied for this role' });
  }
  next();
};

module.exports = { protect, authorize };
