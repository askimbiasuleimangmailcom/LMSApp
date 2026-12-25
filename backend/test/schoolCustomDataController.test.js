const test = require('node:test');
const assert = require('node:assert/strict');
const SchoolAuditLog = require('../models/SchoolAuditLog');
const SchoolCustomRecord = require('../models/SchoolCustomRecord');
const SchoolCustomTable = require('../models/SchoolCustomTable');
const { createRow, createTable, updateRow } = require('../controllers/schoolCustomDataController');

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

const actor = { _id: '2123456789abcdef01234567', name: 'School Admin', email: 'admin@example.test' };
const tableId = '1123456789abcdef01234567';
const table = {
  _id: tableId,
  name: 'Inventory',
  columns: [
    { _id: '3123456789abcdef01234567', key: 'item_name', label: 'Item name', type: 'text', required: true },
    { _id: '4123456789abcdef01234567', key: 'quantity', label: 'Quantity', type: 'number', required: false },
  ],
};

test('creating a custom table starts with five text columns and five rows', async (t) => {
  const originals = {
    create: SchoolCustomTable.create,
    insertMany: SchoolCustomRecord.insertMany,
    auditCreate: SchoolAuditLog.create,
  };
  let createdRows;
  SchoolCustomTable.create = async (value) => ({
    _id: tableId,
    name: value.name,
    columns: value.columns.map((column, index) => ({ _id: `${index}123456789abcdef01234567`, ...column })),
  });
  SchoolCustomRecord.insertMany = async (values) => {
    createdRows = values;
    return values.map((value, index) => ({ _id: `${index}223456789abcdef01234567`, ...value }));
  };
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    SchoolCustomTable.create = originals.create;
    SchoolCustomRecord.insertMany = originals.insertMany;
    SchoolAuditLog.create = originals.auditCreate;
  });

  const res = response();
  await createTable({
    body: { name: 'School Data Table' },
    user: actor,
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.table.columns.length, 5);
  assert.equal(createdRows.length, 5);
  assert.deepEqual(Object.keys(createdRows[0].values), ['column_1', 'column_2', 'column_3', 'column_4', 'column_5']);
});

test('custom table rows accept typed cells and record an audit entry', async (t) => {
  const originals = {
    findById: SchoolCustomTable.findById,
    create: SchoolCustomRecord.create,
    auditCreate: SchoolAuditLog.create,
  };
  let created;
  SchoolCustomTable.findById = async () => table;
  SchoolCustomRecord.create = async (value) => { created = value; return value; };
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    SchoolCustomTable.findById = originals.findById;
    SchoolCustomRecord.create = originals.create;
    SchoolAuditLog.create = originals.auditCreate;
  });

  const res = response();
  await createRow({
    params: { tableId },
    user: actor,
    body: { values: { item_name: 'Exercise book', quantity: 24 } },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(created.values, { item_name: 'Exercise book', quantity: 24 });
  assert.equal(created.table, tableId);
});

test('custom table rows reject missing required cells and unknown columns', async (t) => {
  const originalFindById = SchoolCustomTable.findById;
  const originalCreate = SchoolCustomRecord.create;
  SchoolCustomTable.findById = async () => table;
  SchoolCustomRecord.create = async () => { throw new Error('Rows should not be created'); };
  t.after(() => {
    SchoolCustomTable.findById = originalFindById;
    SchoolCustomRecord.create = originalCreate;
  });

  for (const values of [{ quantity: 2 }, { item_name: 'Exercise book', unknown: 'value' }]) {
    let receivedError;
    await createRow({ params: { tableId }, user: actor, body: { values } }, response(), (error) => { receivedError = error; });
    assert.equal(receivedError.statusCode, 400);
  }
});

test('custom table row updates validate the merged row before saving', async (t) => {
  const originalTableFindById = SchoolCustomTable.findById;
  const originalRecordFindOne = SchoolCustomRecord.findOne;
  const originalAuditCreate = SchoolAuditLog.create;
  const row = {
    _id: '5123456789abcdef01234567',
    values: new Map([['item_name', 'Exercise book'], ['quantity', 24]]),
    save: async () => {},
  };
  SchoolCustomTable.findById = async () => table;
  SchoolCustomRecord.findOne = async () => row;
  SchoolAuditLog.create = async () => ({});
  t.after(() => {
    SchoolCustomTable.findById = originalTableFindById;
    SchoolCustomRecord.findOne = originalRecordFindOne;
    SchoolAuditLog.create = originalAuditCreate;
  });

  const res = response();
  await updateRow({
    params: { tableId, rowId: row._id },
    user: actor,
    body: { values: { quantity: 35 } },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(row.values.quantity, 35);
});
