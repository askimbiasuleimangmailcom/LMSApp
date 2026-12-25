const mongoose = require('mongoose');

const sparseCellSchema = new mongoose.Schema(
  {
    v: { type: mongoose.Schema.Types.Mixed, default: null },
    f: { type: String, default: '' },
    s: { type: mongoose.Schema.Types.Mixed, default: {} },
    richText: { type: [mongoose.Schema.Types.Mixed], default: undefined },
    validation: { type: mongoose.Schema.Types.Mixed, default: null },
    comment: { type: String, default: '' },
  },
  { _id: false }
);

const sheetDataSchema = new mongoose.Schema(
  {
    workbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workbook', required: true, index: true },
    sheetId: { type: String, required: true, index: true },
    cells: { type: Map, of: sparseCellSchema, default: {} },
    mergedCells: { type: [mongoose.Schema.Types.Mixed], default: [] },
    conditionalFormats: { type: [mongoose.Schema.Types.Mixed], default: [] },
    charts: { type: [mongoose.Schema.Types.Mixed], default: [] },
    pivotTables: { type: [mongoose.Schema.Types.Mixed], default: [] },
    objects: { type: [mongoose.Schema.Types.Mixed], default: undefined },
    columnWidths: { type: Map, of: Number, default: undefined },
    rowHeights: { type: Map, of: Number, default: undefined },
  },
  { timestamps: true }
);

sheetDataSchema.index({ workbookId: 1, sheetId: 1 }, { unique: true });

module.exports = mongoose.model('SheetData', sheetDataSchema);
