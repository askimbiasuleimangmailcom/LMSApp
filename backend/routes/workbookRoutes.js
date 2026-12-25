const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const {
  batchMutateCells,
  createSnapshot,
  createWorkbook,
  deleteWorkbook,
  getWorkbook,
  listSnapshots,
  listWorkbooks,
  restoreSnapshot,
  requireWorkbookRole,
  updateSheetLayout,
  updateWorkbook,
} = require('../controllers/workbookController');

const router = express.Router();
router.use(protect);

router.post('/', createWorkbook);
router.get('/', listWorkbooks);
router.get('/:workbookId', requireWorkbookRole('viewer'), getWorkbook);
router.patch('/:workbookId', requireWorkbookRole('editor'), updateWorkbook);
router.delete('/:workbookId', requireWorkbookRole('owner'), deleteWorkbook);
router.patch('/:workbookId/cells/batch', requireWorkbookRole('editor'), batchMutateCells);
router.patch('/:workbookId/sheets/:sheetId/layout', requireWorkbookRole('editor'), updateSheetLayout);
router.post('/:workbookId/versions', requireWorkbookRole('editor'), createSnapshot);
router.get('/:workbookId/versions', requireWorkbookRole('viewer'), listSnapshots);
router.post('/:workbookId/versions/:snapshotId/restore', requireWorkbookRole('editor'), restoreSnapshot);

module.exports = router;
