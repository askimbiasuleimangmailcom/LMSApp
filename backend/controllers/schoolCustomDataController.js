const SchoolCustomRecord = require('../models/SchoolCustomRecord');
const SchoolCustomTable = require('../models/SchoolCustomTable');
const VersionSnapshot = require('../models/VersionSnapshot');
const { recordSchoolAudit } = require('../services/schoolAuditService');

const validationError = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const validTypes = ['text', 'number', 'date', 'boolean'];
const handle = (action) => async (req, res, next) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') error.statusCode = 400;
    if (error.code === 11000) {
      error.statusCode = 409;
      error.message = 'A table with that name already exists';
    }
    next(error);
  }
};

const getTable = async (id) => {
  const table = await SchoolCustomTable.findById(id);
  if (!table) throw validationError('Table not found', 404);
  return table;
};

const makeColumnKey = (label, existingKeys) => {
  let base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  if (!base || !/^[a-z]/.test(base)) base = `field_${base}`.slice(0, 40);
  let key = base;
  let suffix = 2;
  while (existingKeys.has(key)) {
    const tail = `_${suffix}`;
    key = `${base.slice(0, 40 - tail.length)}${tail}`;
    suffix += 1;
  }
  return key;
};

const validateColumn = (input) => {
  const label = typeof input?.label === 'string' ? input.label.trim() : '';
  const type = input?.type || 'text';
  if (!label || label.length > 80) throw validationError('Column label is required and must be 80 characters or fewer');
  if (!validTypes.includes(type)) throw validationError('Select a supported column type');
  if (input.required !== undefined && typeof input.required !== 'boolean') {
    throw validationError('Column required must be true or false');
  }
  const columnUpdates = { label, type, required: input.required || false };
  if (input.width !== undefined) {
    if (!Number.isFinite(Number(input.width)) || Number(input.width) < 70 || Number(input.width) > 500) {
      throw validationError('Column width must be between 70 and 500');
    }
    columnUpdates.width = Number(input.width);
  }
  return columnUpdates;
};

const valueMatchesColumn = (value, column) => {
  if (value === null || value === '') return !column.required;
  if (column.type === 'text') return typeof value === 'string' && value.length <= 2000;
  if (column.type === 'number') {
    return (typeof value === 'number' && Number.isFinite(value)) ||
      (typeof value === 'string' && /^=/.test(value));
  }
  if (column.type === 'boolean') return typeof value === 'boolean';
  if (column.type === 'date') {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      !Number.isNaN(new Date(`${value}T00:00:00.000Z`).getTime()) &&
      new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
  }
  return false;
};

const validateValues = (table, values, partial = false) => {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw validationError('Provide row values as an object');
  }
  const columns = new Map(table.columns.map((column) => [column.key, column]));
  for (const key of Object.keys(values)) {
    if (!columns.has(key)) throw validationError(`Unknown column: ${key}`);
  }
  const normalized = {};
  for (const column of table.columns) {
    const hasValue = Object.hasOwn(values, column.key);
    if (!hasValue) {
      if (!partial && column.required) throw validationError(`${column.label} is required`);
      continue;
    }
    const value = values[column.key];
    if (!valueMatchesColumn(value, column)) {
      throw validationError(`${column.label} must be a valid ${column.type} value`);
    }
    normalized[column.key] = value;
  }
  return normalized;
};

const listTables = handle(async (req, res) => {
  res.json({ tables: await SchoolCustomTable.find().sort({ index: 1, name: 1 }).lean() });
});

const createTable = handle(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 80) throw validationError('Table name is required and must be 80 characters or fewer');
  const columns = Array.from({ length: 5 }, (_, index) => ({
    key: `column_${index + 1}`,
    label: `Column ${index + 1}`,
    type: 'text',
    required: false,
  }));
  const table = await SchoolCustomTable.create({ name, columns, createdBy: req.user._id });
  const rows = await SchoolCustomRecord.insertMany(
    Array.from({ length: 5 }, () => ({
      table: table._id,
      values: Object.fromEntries(columns.map((column) => [column.key, ''])),
      createdBy: req.user._id,
    }))
  );
  await recordSchoolAudit(req.user, 'table.created', 'custom_table', table._id, table.name);
  res.status(201).json({ table, rows });
});

const updateTable = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  if (req.body?.name !== undefined) {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 80) throw validationError('Table name is required and must be 80 characters or fewer');
    table.name = name;
  }
  if (req.body?.color !== undefined) {
    if (typeof req.body.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(req.body.color)) {
      throw validationError('Choose a valid six-digit hex tab color');
    }
    table.color = req.body.color;
  }
  if (req.body?.isHidden !== undefined) {
    if (typeof req.body.isHidden !== 'boolean') throw validationError('isHidden must be true or false');
    table.isHidden = req.body.isHidden;
  }
  if (req.body?.isProtected !== undefined) {
    if (typeof req.body.isProtected !== 'boolean') throw validationError('isProtected must be true or false');
    table.isProtected = req.body.isProtected;
  }
  if (req.body?.index !== undefined) {
    if (!Number.isInteger(req.body.index) || req.body.index < 0) throw validationError('Sheet index must be a non-negative integer');
    table.index = req.body.index;
  }
  if (req.body?.columnWidths !== undefined) {
    if (!req.body.columnWidths || typeof req.body.columnWidths !== 'object' || Array.isArray(req.body.columnWidths)) {
      throw validationError('Column widths must be an object');
    }
    table.columnWidths = Object.fromEntries(
      Object.entries(req.body.columnWidths).map(([key, value]) => [key, Math.max(70, Math.min(500, Number(value) || 150))])
    );
  }
  if (req.body?.rowHeights !== undefined) {
    if (!req.body.rowHeights || typeof req.body.rowHeights !== 'object' || Array.isArray(req.body.rowHeights)) {
      throw validationError('Row heights must be an object');
    }
    table.rowHeights = Object.fromEntries(
      Object.entries(req.body.rowHeights).map(([key, value]) => [key, Math.max(24, Math.min(180, Number(value) || 38))])
    );
  }
  await table.save();
  await recordSchoolAudit(req.user, 'table.updated', 'custom_table', table._id, table.name, 'Updated table metadata');
  res.json({ table });
});

const deleteTable = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  await SchoolCustomRecord.deleteMany({ table: table._id });
  await table.deleteOne();
  await recordSchoolAudit(req.user, 'table.deleted', 'custom_table', table._id, table.name, 'Table and its rows deleted');
  res.json({ message: 'Table and rows deleted' });
});

const addColumn = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const column = validateColumn(req.body);
  const existingKeys = new Set(table.columns.map((item) => item.key));
  column.key = makeColumnKey(column.label, existingKeys);
  table.columns.push(column);
  await table.save();
  const added = table.columns[table.columns.length - 1];
  await recordSchoolAudit(req.user, 'column.created', 'custom_table', table._id, table.name, `Added column ${added.label}`);
  res.status(201).json({ table, column: added });
});

const updateColumn = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const column = table.columns.id(req.params.columnId);
  if (!column) throw validationError('Column not found', 404);
  const updates = validateColumn({ ...req.body, required: req.body?.required ?? column.required });
  const records = await SchoolCustomRecord.find({ table: table._id }).select('values').lean();
  for (const record of records) {
    const value = record.values?.[column.key];
    if (value !== undefined && !valueMatchesColumn(value, updates)) {
      throw validationError(`Existing values prevent changing ${column.label} to this type`);
    }
    if (updates.required && (value === undefined || value === null || value === '')) {
      throw validationError(`Existing rows must have a value before ${column.label} can be required`);
    }
  }
  Object.assign(column, updates);
  await table.save();
  await recordSchoolAudit(req.user, 'column.updated', 'custom_table', table._id, table.name, `Updated column ${column.label}`);
  res.json({ table, column });
});

const deleteColumn = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const column = table.columns.id(req.params.columnId);
  if (!column) throw validationError('Column not found', 404);
  const columnName = column.label;
  table.columns.pull({ _id: column._id });
  await SchoolCustomRecord.updateMany({ table: table._id }, { $unset: { [`values.${column.key}`]: 1 } });
  await table.save();
  await recordSchoolAudit(req.user, 'column.deleted', 'custom_table', table._id, table.name, `Deleted column ${columnName}`);
  res.json({ table });
});

const listRows = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const rows = await SchoolCustomRecord.find({ table: table._id }).sort({ createdAt: -1 }).lean();
  res.json({ rows });
});

const createRow = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  if (table.isProtected) throw validationError('This sheet is protected', 403);
  const values = validateValues(table, req.body?.values);
  const row = await SchoolCustomRecord.create({ table: table._id, values, createdBy: req.user._id });
  await recordSchoolAudit(req.user, 'row.created', 'custom_table', table._id, table.name, 'Added a row');
  res.status(201).json({ row });
});

const updateRow = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  if (table.isProtected) throw validationError('This sheet is protected', 403);
  const row = await SchoolCustomRecord.findOne({ _id: req.params.rowId, table: table._id });
  if (!row) throw validationError('Row not found', 404);
  const currentValues = Object.fromEntries(row.values);
  const updates = validateValues(table, req.body?.values, true);
  const nextValues = { ...currentValues, ...updates };
  validateValues(table, nextValues);
  row.values = nextValues;
  if (Object.hasOwn(req.body || {}, 'metadata')) {
    if (!req.body.metadata || typeof req.body.metadata !== 'object' || Array.isArray(req.body.metadata)) {
      throw validationError('Cell metadata must be an object');
    }
    const currentMetadata = row.metadata instanceof Map
      ? Object.fromEntries(row.metadata)
      : (row.metadata || {});
    row.metadata = { ...currentMetadata, ...req.body.metadata };
  }
  await row.save();
  await recordSchoolAudit(req.user, 'row.updated', 'custom_table', table._id, table.name, 'Updated row values');
  res.json({ row });
});

const deleteRow = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  if (table.isProtected) throw validationError('This sheet is protected', 403);
  const row = await SchoolCustomRecord.findOneAndDelete({ _id: req.params.rowId, table: table._id });
  if (!row) throw validationError('Row not found', 404);
  await recordSchoolAudit(req.user, 'row.deleted', 'custom_table', table._id, table.name, 'Deleted a row');
  res.json({ message: 'Row deleted' });
});

const duplicateTable = handle(async (req, res) => {
  const source = await getTable(req.params.tableId);
  const name = `${source.name} Copy`.slice(0, 80);
  const sourceColumns = source.columns.map((column) => ({
    key: column.key,
    label: column.label,
    type: column.type,
    required: column.required,
  }));
  const duplicate = await SchoolCustomTable.create({
    name,
    columns: sourceColumns,
    createdBy: req.user._id,
    color: source.color,
    isHidden: false,
    isProtected: false,
    index: (await SchoolCustomTable.countDocuments()) + 1,
  });
  const sourceRows = await SchoolCustomRecord.find({ table: source._id }).sort({ createdAt: 1 }).lean();
  const copiedRows = await SchoolCustomRecord.insertMany(
    sourceRows.map((row) => ({
      table: duplicate._id,
      values: Object.fromEntries(sourceColumns.map((column) => [column.key, row.values?.[column.key] ?? (column.type === 'boolean' ? false : column.type === 'number' ? null : '')])),
      metadata: row.metadata || {},
      createdBy: req.user._id,
    }))
  );
  await recordSchoolAudit(req.user, 'table.duplicated', 'custom_table', duplicate._id, duplicate.name, `Duplicated from ${source.name}`);
  res.status(201).json({ table: duplicate, rows: copiedRows });
});

const createTableSnapshot = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const rows = await SchoolCustomRecord.find({ table: table._id }).sort({ createdAt: 1 }).lean();
  const label = typeof req.body?.label === 'string' && req.body.label.trim()
    ? req.body.label.trim().slice(0, 120)
    : 'Saved snapshot';
  const snapshot = await VersionSnapshot.create({
    workbookId: table._id,
    createdBy: req.user._id,
    label,
    snapshotData: { table, rows },
  });
  res.status(201).json({ snapshot });
});

const listTableSnapshots = handle(async (req, res) => {
  await getTable(req.params.tableId);
  const snapshots = await VersionSnapshot.find({ workbookId: req.params.tableId })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('createdBy', 'name email')
    .lean();
  res.json({ snapshots });
});

const restoreTableSnapshot = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const snapshot = await VersionSnapshot.findOne({
    _id: req.params.snapshotId,
    workbookId: table._id,
  });
  if (!snapshot) throw validationError('Version snapshot not found', 404);
  const snapshotTable = snapshot.snapshotData?.table;
  const snapshotRows = snapshot.snapshotData?.rows || [];
  if (snapshotTable) {
    table.name = snapshotTable.name || table.name;
    table.columns = snapshotTable.columns || table.columns;
    table.color = snapshotTable.color || table.color;
    table.isHidden = Boolean(snapshotTable.isHidden);
    table.isProtected = Boolean(snapshotTable.isProtected);
    await table.save();
  }
  await SchoolCustomRecord.deleteMany({ table: table._id });
  if (snapshotRows.length) {
    await SchoolCustomRecord.insertMany(snapshotRows.map((row) => ({
      table: table._id,
      values: row.values || {},
      metadata: row.metadata || {},
      createdBy: req.user._id,
    })));
  }
  await recordSchoolAudit(req.user, 'table.restored', 'custom_table', table._id, table.name, `Restored snapshot ${snapshot.label}`);
  res.json({ restored: true, table });
});

const parseJsonArray = (value, fallback = []) => {
  if (typeof value !== 'string') return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const listRowsQuery = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 500);
  const queryText = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const sort = parseJsonArray(req.query.sort);
  const filters = parseJsonArray(req.query.filters);
  const mongoFilter = { table: table._id };

  if (queryText) {
    const escaped = queryText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expression = new RegExp(escaped, 'i');
    mongoFilter.$or = table.columns.map((column) => ({ [`values.${column.key}`]: expression }));
  }

  for (const filter of filters) {
    if (!filter || typeof filter !== 'object') continue;
    const column = table.columns.find((item) => item.key === filter.id);
    if (!column) continue;
    if (column.type === 'number') {
      const range = {};
      if (filter.min !== '' && filter.min !== null && filter.min !== undefined) {
        const min = Number(filter.min);
        if (Number.isFinite(min)) range.$gte = min;
      }
      if (filter.max !== '' && filter.max !== null && filter.max !== undefined) {
        const max = Number(filter.max);
        if (Number.isFinite(max)) range.$lte = max;
      }
      if (Object.keys(range).length) mongoFilter[`values.${column.key}`] = range;
    } else if (column.type === 'date') {
      const range = {};
      if (filter.from) range.$gte = filter.from;
      if (filter.to) range.$lte = filter.to;
      if (Object.keys(range).length) mongoFilter[`values.${column.key}`] = range;
    } else if (Array.isArray(filter.values) && filter.values.length) {
      mongoFilter[`values.${column.key}`] = { $in: filter.values };
    } else if (typeof filter.value === 'string' && filter.value.trim()) {
      const escaped = filter.value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      mongoFilter[`values.${column.key}`] = new RegExp(escaped, 'i');
    }
  }

  const mongooseSort = {};
  for (const item of sort) {
    if (!item || typeof item.id !== 'string') continue;
    if (table.columns.some((column) => column.key === item.id)) {
      mongooseSort[`values.${item.id}`] = item.desc ? -1 : 1;
    }
  }
  const [rows, total] = await Promise.all([
    SchoolCustomRecord.find(mongoFilter)
      .sort(Object.keys(mongooseSort).length ? mongooseSort : { createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    SchoolCustomRecord.countDocuments(mongoFilter),
  ]);

  const allFilteredRows = await SchoolCustomRecord.find(mongoFilter).select('values').lean();
  const aggregates = {};
  for (const column of table.columns) {
    if (column.type !== 'number') continue;
    const values = allFilteredRows
      .map((row) => row.values?.[column.key])
      .filter((value) => typeof value === 'number' && Number.isFinite(value));
    const sum = values.reduce((total, value) => total + value, 0);
    aggregates[column.key] = {
      count: values.length,
      sum,
      avg: values.length ? sum / values.length : 0,
    };
  }

  res.json({
    rows,
    total,
    aggregates,
    pagination: { page, limit, pages: Math.ceil(total / limit) },
  });
});

const bulkUpdateRows = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  if (table.isProtected) throw validationError('This sheet is protected', 403);
  if (!['admin', 'superadmin'].includes(req.user.role)) {
    throw validationError('Only administrators can perform bulk updates', 403);
  }
  const ids = Array.isArray(req.body?.rowIds) ? req.body.rowIds : [];
  const values = req.body?.values;
  if (!ids.length) throw validationError('Select at least one row');
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw validationError('Provide bulk values as an object');
  }
  const normalized = validateValues(table, values, true);
  if (!Object.keys(normalized).length) throw validationError('Provide at least one value to update');
  const mongoose = require('mongoose');
  const validIds = ids.filter((id) => typeof id === 'string' && mongoose.isValidObjectId(id));
  if (!validIds.length) throw validationError('No valid row IDs were provided');

  const session = await SchoolCustomRecord.startSession();
  let modified = 0;
  try {
    await session.withTransaction(async () => {
      const operations = validIds.map((id) => {
        const $set = {};
        for (const [key, value] of Object.entries(normalized)) $set[`values.${key}`] = value;
        return {
          updateOne: {
            filter: { _id: id, table: table._id },
            update: { $set },
          },
        };
      });
      const result = await SchoolCustomRecord.bulkWrite(operations, { session });
      modified = result.modifiedCount;
    });
  } finally {
    await session.endSession();
  }
  await recordSchoolAudit(req.user, 'rows.bulk_updated', 'custom_table', table._id, table.name, `Updated ${modified} rows`);
  res.json({ modified, message: `${modified} row(s) updated` });
});

const bulkDeleteRows = handle(async (req, res) => {
  const table = await getTable(req.params.tableId);
  if (table.isProtected) throw validationError('This sheet is protected', 403);
  if (!['admin', 'superadmin'].includes(req.user.role)) {
    throw validationError('Only administrators can perform bulk deletes', 403);
  }
  const ids = Array.isArray(req.body?.rowIds) ? req.body.rowIds : [];
  if (!ids.length) throw validationError('Select at least one row');
  const mongoose = require('mongoose');
  const validIds = ids.filter((id) => typeof id === 'string' && mongoose.isValidObjectId(id));
  if (!validIds.length) throw validationError('No valid row IDs were provided');

  const session = await SchoolCustomRecord.startSession();
  let deleted = 0;
  try {
    await session.withTransaction(async () => {
      const result = await SchoolCustomRecord.deleteMany(
        { _id: { $in: validIds }, table: table._id },
        { session }
      );
      deleted = result.deletedCount;
    });
  } finally {
    await session.endSession();
  }
  await recordSchoolAudit(req.user, 'rows.bulk_deleted', 'custom_table', table._id, table.name, `Deleted ${deleted} rows`);
  res.json({ deleted, message: `${deleted} row(s) deleted` });
});

module.exports = {
  addColumn,
  bulkDeleteRows,
  bulkUpdateRows,
  createTableSnapshot,
  createRow,
  createTable,
  deleteColumn,
  deleteRow,
  deleteTable,
  duplicateTable,
  listRows,
  listRowsQuery,
  listTableSnapshots,
  listTables,
  restoreTableSnapshot,
  updateColumn,
  updateRow,
  updateTable,
};
