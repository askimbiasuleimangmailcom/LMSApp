const express = require('express');
const { protect, administratorOnly } = require('../middleware/authMiddleware');
const { bulkUpdateRows, bulkDeleteRows } = require('../controllers/schoolCustomDataController');

const router = express.Router();

router.use(protect, administratorOnly);
router.patch('/:tableId/update', bulkUpdateRows);
router.post('/:tableId/delete', bulkDeleteRows);

module.exports = router;
