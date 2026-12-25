const Workbook = require('../models/Workbook');
const SheetData = require('../models/SheetData');
const VersionSnapshot = require('../models/VersionSnapshot');

const badRequest = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

const parseDimensionMap = (value, name, minimum, maximum) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest(`${name} must be an object of zero-based indexes and sizes`);
  }
  const entries = Object.entries(value);
  if (entries.length > 100000) throw badRequest(`${name} may contain at most 100000 entries`);
  for (const [index, size] of entries) {
    if (!/^(0|[1-9]\d*)$/.test(index) || !Number.isSafeInteger(Number(index))) {
      throw badRequest(`${name} indexes must be non-negative integers`);
    }
    if (typeof size !== 'number' || !Number.isFinite(size) || size < minimum || size > maximum) {
      throw badRequest(`${name} sizes must be between ${minimum} and ${maximum}`);
    }
  }
  return new Map(entries);
};

const roleFor = (workbook, userId) => {
  if (workbook.ownerId.toString() === userId.toString()) return 'owner';
  const collaborator = (workbook.collaborators || []).find((item) => item.userId.toString() === userId.toString());
  return collaborator?.role || null;
};

const requireWorkbookRole = (minimumRole) => async (req, res, next) => {
  try {
    const workbook = await Workbook.findById(req.params.workbookId || req.params.id);
    if (!workbook) return res.status(404).json({ message: 'Workbook not found' });
    const role = roleFor(workbook, req.user._id);
    if (!role) return res.status(403).json({ message: 'You do not have access to this workbook' });
    if (minimumRole === 'editor' && role === 'viewer') return res.status(403).json({ message: 'View-only access' });
    req.workbook = workbook;
    req.workbookRole = role;
    next();
  } catch (error) {
    if (error.name === 'CastError') error.statusCode = 400;
    next(error);
  }
};

const createWorkbook = async (req, res, next) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title || title.length > 120) throw badRequest('Workbook title is required and must be 120 characters or fewer');
    const sheetId = new (require('mongoose').Types.ObjectId)().toString();
    const workbook = await Workbook.create({
      title,
      ownerId: req.user._id,
      collaborators: [{ userId: req.user._id, role: 'owner' }],
      sheets: [{ sheetId, name: 'Sheet1', index: 0, color: '#217346', isHidden: false, isProtected: false }],
      namedRanges: [],
    });
    await SheetData.create({ workbookId: workbook._id, sheetId, cells: {}, mergedCells: [], conditionalFormats: [], charts: [], pivotTables: [] });
    res.status(201).json({ workbook });
  } catch (error) {
    next(error);
  }
};

const listWorkbooks = async (req, res, next) => {
  try {
    const workbooks = await Workbook.find({
      $or: [{ ownerId: req.user._id }, { 'collaborators.userId': req.user._id }],
    }).sort({ updatedAt: -1 }).lean();
    res.json({ workbooks });
  } catch (error) {
    next(error);
  }
};

const getWorkbook = async (req, res, next) => {
  try {
    const sheetDocuments = await SheetData.find({ workbookId: req.workbook._id });
    const sheets = sheetDocuments.map((sheet) => sheet.toObject({ flattenMaps: true }));
    res.json({ workbook: req.workbook, sheets, role: req.workbookRole });
  } catch (error) {
    next(error);
  }
};

const updateSheetLayout = async (req, res, next) => {
  try {
    const { columnWidths, rowHeights } = req.body || {};
    if (columnWidths === undefined && rowHeights === undefined) {
      throw badRequest('Provide columnWidths or rowHeights');
    }
    const sheetData = await SheetData.findOne({
      workbookId: req.workbook._id,
      sheetId: req.params.sheetId,
    });
    if (!sheetData) throw badRequest('Sheet not found', 404);
    if (columnWidths !== undefined) {
      sheetData.columnWidths = parseDimensionMap(columnWidths, 'columnWidths', 70, 2000);
    }
    if (rowHeights !== undefined) {
      sheetData.rowHeights = parseDimensionMap(rowHeights, 'rowHeights', 24, 1000);
    }
    await sheetData.save();
    res.json({ sheet: sheetData.toObject({ flattenMaps: true }) });
  } catch (error) {
    if (error.name === 'ValidationError') error.statusCode = 400;
    next(error);
  }
};

const updateWorkbook = async (req, res, next) => {
  try {
    const updates = {};
    if (typeof req.body?.title === 'string') {
      const title = req.body.title.trim();
      if (!title || title.length > 120) throw badRequest('Workbook title is required');
      updates.title = title;
    }
    if (Array.isArray(req.body?.sheets)) updates.sheets = req.body.sheets;
    if (Array.isArray(req.body?.namedRanges)) updates.namedRanges = req.body.namedRanges;
    if (Array.isArray(req.body?.collaborators) && req.workbookRole === 'owner') updates.collaborators = req.body.collaborators;
    if (!Object.keys(updates).length) throw badRequest('Provide workbook changes');
    Object.assign(req.workbook, updates);
    await req.workbook.save();
    res.json({ workbook: req.workbook });
  } catch (error) {
    if (error.name === 'ValidationError') error.statusCode = 400;
    next(error);
  }
};

const deleteWorkbook = async (req, res, next) => {
  try {
    if (req.workbookRole !== 'owner') return res.status(403).json({ message: 'Only the owner can delete a workbook' });
    await SheetData.deleteMany({ workbookId: req.workbook._id });
    await VersionSnapshot.deleteMany({ workbookId: req.workbook._id });
    await req.workbook.deleteOne();
    res.json({ message: 'Workbook deleted' });
  } catch (error) {
    next(error);
  }
};

const batchMutateCells = async (req, res, next) => {
  const session = await SheetData.startSession();
  try {
    const sheetId = typeof req.body?.sheetId === 'string' ? req.body.sheetId : '';
    const mutations = Array.isArray(req.body?.mutations) ? req.body.mutations : [];
    if (!sheetId) throw badRequest('sheetId is required');
    if (!mutations.length) throw badRequest('Provide at least one cell mutation');
    if (mutations.length > 5000) throw badRequest('A batch may contain at most 5000 mutations');

    let sheetData;
    await session.withTransaction(async () => {
      sheetData = await SheetData.findOne({ workbookId: req.workbook._id, sheetId }).session(session);
      if (!sheetData) throw badRequest('Sheet not found', 404);
      for (const mutation of mutations) {
        if (!mutation || typeof mutation.address !== 'string' || !/^row:\d+:\d+$/.test(mutation.address)) {
          throw badRequest('Each mutation must use an address such as row:0:0');
        }
        if (Object.hasOwn(mutation, 'delete') && mutation.delete) sheetData.cells.delete(mutation.address);
        else {
          sheetData.cells.set(mutation.address, {
            v: mutation.v ?? null,
            f: typeof mutation.f === 'string' ? mutation.f : '',
            s: mutation.s && typeof mutation.s === 'object' ? mutation.s : {},
            validation: mutation.validation ?? null,
            comment: typeof mutation.comment === 'string' ? mutation.comment : '',
          });
        }
      }
      sheetData.markModified('cells');
      await sheetData.save({ session });
    });
    res.json({ sheet: sheetData, applied: mutations.length });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

const createSnapshot = async (req, res, next) => {
  try {
    const sheets = await SheetData.find({ workbookId: req.workbook._id }).lean();
    const label = typeof req.body?.label === 'string' && req.body.label.trim()
      ? req.body.label.trim().slice(0, 120)
      : 'Saved snapshot';
    const snapshot = await VersionSnapshot.create({
      workbookId: req.workbook._id,
      createdBy: req.user._id,
      label,
      snapshotData: { workbook: req.workbook, sheets },
    });
    res.status(201).json({ snapshot });
  } catch (error) {
    next(error);
  }
};

const listSnapshots = async (req, res, next) => {
  try {
    const snapshots = await VersionSnapshot.find({ workbookId: req.workbook._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('createdBy', 'name email')
      .lean();
    res.json({ snapshots });
  } catch (error) {
    next(error);
  }
};

const restoreSnapshot = async (req, res, next) => {
  try {
    const snapshot = await VersionSnapshot.findOne({ _id: req.params.snapshotId, workbookId: req.workbook._id });
    if (!snapshot) return res.status(404).json({ message: 'Version snapshot not found' });
    const snapshotWorkbook = snapshot.snapshotData?.workbook;
    if (snapshotWorkbook) {
      if (snapshotWorkbook.title) req.workbook.title = snapshotWorkbook.title;
      if (Array.isArray(snapshotWorkbook.sheets)) req.workbook.sheets = snapshotWorkbook.sheets;
      if (Array.isArray(snapshotWorkbook.namedRanges)) req.workbook.namedRanges = snapshotWorkbook.namedRanges;
      await req.workbook.save();
    }
    for (const sheet of snapshot.snapshotData?.sheets || []) {
      await SheetData.findOneAndUpdate(
        { workbookId: req.workbook._id, sheetId: sheet.sheetId },
        { $set: sheet },
        { upsert: true, runValidators: true }
      );
    }
    res.json({ workbook: req.workbook, restored: true });
  } catch (error) {
    if (error.name === 'CastError') error.statusCode = 400;
    next(error);
  }
};

module.exports = {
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
};
