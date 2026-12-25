const express = require('express');
const TableView = require('../models/TableView');
const { protect, administratorOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.get('/', administratorOnly, async (req, res, next) => {
  try {
    const tableKey = typeof req.query.tableKey === 'string' ? req.query.tableKey.trim() : '';
    if (!tableKey) return res.status(400).json({ message: 'tableKey is required' });
    const views = await TableView.find({ user: req.user._id, tableKey }).sort({ updatedAt: -1 }).lean();
    res.json({ views });
  } catch (error) {
    next(error);
  }
});

router.post('/', administratorOnly, async (req, res, next) => {
  try {
    const tableKey = typeof req.body?.tableKey === 'string' ? req.body.tableKey.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!tableKey || tableKey.length > 120) return res.status(400).json({ message: 'A valid tableKey is required' });
    if (!name || name.length > 80) return res.status(400).json({ message: 'View name is required' });
    if (!req.body?.state || typeof req.body.state !== 'object' || Array.isArray(req.body.state)) {
      return res.status(400).json({ message: 'View state must be an object' });
    }
    const view = await TableView.findOneAndUpdate(
      { user: req.user._id, tableKey, name },
      { $set: { state: req.body.state } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ view });
  } catch (error) {
    if (error.code === 11000) error.statusCode = 409;
    next(error);
  }
});

router.patch('/:viewId', administratorOnly, async (req, res, next) => {
  try {
    const view = await TableView.findOne({ _id: req.params.viewId, user: req.user._id });
    if (!view) return res.status(404).json({ message: 'Saved view not found' });
    if (req.body?.name !== undefined) {
      if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 80) {
        return res.status(400).json({ message: 'View name is required' });
      }
      view.name = req.body.name.trim();
    }
    if (req.body?.state !== undefined) {
      if (!req.body.state || typeof req.body.state !== 'object' || Array.isArray(req.body.state)) {
        return res.status(400).json({ message: 'View state must be an object' });
      }
      view.state = req.body.state;
    }
    await view.save();
    res.json({ view });
  } catch (error) {
    if (error.name === 'CastError') error.statusCode = 400;
    next(error);
  }
});

router.delete('/:viewId', administratorOnly, async (req, res, next) => {
  try {
    const view = await TableView.findOneAndDelete({ _id: req.params.viewId, user: req.user._id });
    if (!view) return res.status(404).json({ message: 'Saved view not found' });
    res.json({ message: 'Saved view deleted' });
  } catch (error) {
    if (error.name === 'CastError') error.statusCode = 400;
    next(error);
  }
});

module.exports = router;
