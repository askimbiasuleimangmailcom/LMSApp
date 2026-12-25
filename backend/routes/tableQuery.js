const express = require('express');
const { protect, administratorOnly } = require('../middleware/authMiddleware');
const { listRowsQuery } = require('../controllers/schoolCustomDataController');

const router = express.Router();

router.use(protect, administratorOnly);
router.get('/:tableId', listRowsQuery);

module.exports = router;
