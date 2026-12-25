const express = require('express');
const {
  getAccountBranding,
  getCurrentBranding,
  getPublicBranding,
  removeLandingImage,
  removeLogo,
  updateAccountBranding,
  updateGlobalColor,
  uploadLandingImage,
  uploadLogo,
} = require('../controllers/brandingController');
const { protect, requireSuperAdmin } = require('../middleware/authMiddleware');
const brandingLogoUpload = require('../middleware/brandingLogoUpload');
const { brandingLandingImageUpload } = brandingLogoUpload;

const router = express.Router();

router.get('/', getPublicBranding);
router.get('/me', protect, getCurrentBranding);
router.get('/accounts/:userId', protect, requireSuperAdmin, getAccountBranding);
router.patch('/', protect, requireSuperAdmin, updateGlobalColor);
router.patch('/accounts/:userId', protect, requireSuperAdmin, updateAccountBranding);
router.post('/logo', protect, requireSuperAdmin, brandingLogoUpload, uploadLogo);
router.delete('/logo', protect, requireSuperAdmin, removeLogo);
router.post('/landing-image', protect, requireSuperAdmin, brandingLandingImageUpload, uploadLandingImage);
router.delete('/landing-image', protect, requireSuperAdmin, removeLandingImage);

module.exports = router;
