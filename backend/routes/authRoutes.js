const express = require('express');
const { rateLimit } = require('express-rate-limit');
const {
  changePassword,
  getCurrentUser,
  googleLogin,
  login,
  register,
  requestEmailLoginCode,
  updateProfile,
  verifyEmailLoginCode,
} = require('../controllers/authController');
const {
  beginSetup,
  getStatus,
  removeMethod,
  sendAuthenticatorRecoveryCode,
  sendEmailCode,
  verifyCode,
  verifyAuthenticatorRecoveryCode,
} = require('../controllers/twoFactorController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const profilePhotoUpload = require('../middleware/profilePhotoUpload');
const loadTwoFactorContext = require('../middleware/twoFactorContext');

const router = express.Router();
const createTwoFactorLimit = () => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
const twoFactorSetupLimit = createTwoFactorLimit();
const twoFactorEmailCodeLimit = createTwoFactorLimit();
const twoFactorVerifyLimit = createTwoFactorLimit();
const twoFactorRemoveLimit = createTwoFactorLimit();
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
const emailLoginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
const emailLoginVerifyLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

router.post('/register', profileLimit, profilePhotoUpload, register);
router.post('/login', login);
router.post('/email-login', emailLoginLimit, requestEmailLoginCode);
router.post('/email-login/verify', emailLoginVerifyLimit, verifyEmailLoginCode);
router.post('/google', googleLoginLimit, googleLogin);
router.get('/me', protect, getCurrentUser);
router.patch('/profile', protect, requirePermission('account.profile.update'), profileLimit, profilePhotoUpload, updateProfile);
router.post('/change-password', protect, requirePermission('account.password.change'), passwordLimit, changePassword);
router.get('/2fa/status', protect, requirePermission('account.security.read'), getStatus);
router.post('/2fa/setup', twoFactorSetupLimit, loadTwoFactorContext, requirePermission('account.security.manage'), beginSetup);
router.post('/2fa/email-code', twoFactorEmailCodeLimit, loadTwoFactorContext, requirePermission('account.security.manage'), sendEmailCode);
router.post('/2fa/recovery-email', twoFactorEmailCodeLimit, loadTwoFactorContext, sendAuthenticatorRecoveryCode);
router.post('/2fa/recovery-email/verify', twoFactorVerifyLimit, loadTwoFactorContext, verifyAuthenticatorRecoveryCode);
router.post('/2fa/verify', twoFactorVerifyLimit, loadTwoFactorContext, verifyCode);
router.post('/2fa/remove', protect, requirePermission('account.security.manage'), twoFactorRemoveLimit, removeMethod);

module.exports = router;
