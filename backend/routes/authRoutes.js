const express = require('express');
const { rateLimit } = require('express-rate-limit');
const {
  changePassword,
  getCurrentUser,
  googleLogin,
  login,
  register,
  updateProfile,
} = require('../controllers/authController');
const {
  beginSetup,
  getStatus,
  removeMethod,
  sendEmailCode,
  verifyCode,
} = require('../controllers/twoFactorController');
const { protect } = require('../middleware/authMiddleware');
const profilePhotoUpload = require('../middleware/profilePhotoUpload');
const loadTwoFactorContext = require('../middleware/twoFactorContext');

const router = express.Router();
const twoFactorLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
const profileLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
const passwordLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
const googleLoginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

router.post('/register', profileLimit, profilePhotoUpload, register);
router.post('/login', login);
router.post('/google', googleLoginLimit, googleLogin);
router.get('/me', protect, getCurrentUser);
router.patch('/profile', protect, profileLimit, profilePhotoUpload, updateProfile);
router.post('/change-password', protect, passwordLimit, changePassword);
router.get('/2fa/status', protect, getStatus);
router.post('/2fa/setup', twoFactorLimit, loadTwoFactorContext, beginSetup);
router.post('/2fa/email-code', twoFactorLimit, loadTwoFactorContext, sendEmailCode);
router.post('/2fa/verify', twoFactorLimit, loadTwoFactorContext, verifyCode);
router.post('/2fa/remove', protect, twoFactorLimit, removeMethod);

module.exports = router;
