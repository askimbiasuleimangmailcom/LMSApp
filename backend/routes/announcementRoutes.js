const express = require('express');
const {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  markAnnouncementRead,
  updateAnnouncement,
} = require('../controllers/announcementController');
const { protect, requirePermission } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', requirePermission('announcements.read'), listAnnouncements);
router.post('/', requirePermission('announcements.create'), createAnnouncement);
router.patch('/:announcementId', updateAnnouncement);
router.delete('/:announcementId', deleteAnnouncement);
router.post('/:announcementId/read', requirePermission('announcements.read'), markAnnouncementRead);

module.exports = router;
