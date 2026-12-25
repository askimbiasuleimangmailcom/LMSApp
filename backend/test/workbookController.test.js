const test = require('node:test');
const assert = require('node:assert/strict');
const SheetData = require('../models/SheetData');
const { updateSheetLayout } = require('../controllers/workbookController');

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

test('workbook editors can persist valid row and column dimensions', async (t) => {
  const originalFindOne = SheetData.findOne;
  let saved = false;
  const sheet = {
    save: async () => { saved = true; },
    toObject: ({ flattenMaps }) => ({ flattenMaps }),
  };
  SheetData.findOne = async () => sheet;
  t.after(() => { SheetData.findOne = originalFindOne; });

  const res = response();
  await updateSheetLayout({
    workbook: { _id: '1123456789abcdef01234567' },
    params: { sheetId: 'sheet-one' },
    body: {
      columnWidths: { 0: 120, 1: 240 },
      rowHeights: { 0: 38 },
    },
  }, res, (error) => { throw error; });

  assert.equal(saved, true);
  assert.deepEqual([...sheet.columnWidths.entries()], [['0', 120], ['1', 240]]);
  assert.deepEqual([...sheet.rowHeights.entries()], [['0', 38]]);
  assert.deepEqual(res.body, { sheet: { flattenMaps: true } });
});

test('workbook layout rejects invalid indexes and out-of-range dimensions', async (t) => {
  const originalFindOne = SheetData.findOne;
  let saved = false;
  const sheet = { save: async () => { saved = true; } };
  SheetData.findOne = async () => sheet;
  t.after(() => { SheetData.findOne = originalFindOne; });

  for (const body of [
    { columnWidths: { '-1': 120 } },
    { columnWidths: { 0: 20 } },
    { rowHeights: { 0: 1001 } },
  ]) {
    let receivedError;
    await updateSheetLayout({
      workbook: { _id: '1123456789abcdef01234567' },
      params: { sheetId: 'sheet-one' },
      body,
    }, response(), (error) => { receivedError = error; });
    assert.equal(receivedError.statusCode, 400);
  }
  assert.equal(saved, false);
});
