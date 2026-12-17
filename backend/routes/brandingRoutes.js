const express = require('express');
const {
  getAccountBranding,
  getCurrentBranding,
  getPublicBranding,
  removeLogo,
  updateAccountBranding,
  updateGlobalColor,
  uploadLogo,
} = require('../controllers/brandingController');
const { protect, requireSuperAdmin } = require('../middleware/authMiddleware');
const brandingLogoUpload = require('../middleware/brandingLogoUpload');

const router = express.Router();

router.get('/', getPublicBranding);
router.get('/me', protect, getCurrentBranding);
router.get('/accounts/:userId', protect, requireSuperAdmin, getAccountBranding);
router.patch('/', protect, requireSuperAdmin, updateGlobalColor);
router.patch('/accounts/:userId', protect, requireSuperAdmin, updateAccountBranding);
router.post('/logo', protect, requireSuperAdmin, brandingLogoUpload, uploadLogo);
router.delete('/logo', protect, requireSuperAdmin, removeLogo);

module.exports = router;
