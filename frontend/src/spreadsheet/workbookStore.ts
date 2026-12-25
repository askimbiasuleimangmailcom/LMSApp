import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

export type CellAddress = { row: number; column: number }
export type RangeSelection = { start: CellAddress; end: CellAddress }

export type CellStyle = {
  fontFamily?: string
  fontSize?: number
  color?: string
  backgroundColor?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  align?: 'left' | 'center' | 'right'
  wrap?: boolean
  border?: boolean
  numberFormat?: 'number' | 'currency' | 'percent'
}

export type SheetCell = {
  v: unknown
  f: string
  s: CellStyle
  validation?: unknown
  comment?: string
}

export type SheetInfo = {
  sheetId: string
  name: string
  index: number
  color: string
  isHidden: boolean
  isProtected: boolean
}

export type ConditionalRule = {
  id: string
  range: RangeSelection
  type: 'greaterThan' | 'lessThan' | 'equal' | 'textContains' | 'duplicate'
  value: unknown
  style: CellStyle
}

export type WorkbookCommand = {
  id: string
  label: string
  sheetId?: string
  before: {
    cells: Record<string, SheetCell | null>
    styles: Record<string, CellStyle>
    layout?: { columnWidths?: Record<number, number>; rowHeights?: Record<number, number> }
  }
  after: {
    cells: Record<string, SheetCell | null>
    styles: Record<string, CellStyle>
    layout?: { columnWidths?: Record<number, number>; rowHeights?: Record<number, number> }
  }
  timestamp: number
}

type WorkbookState = {
  activeWorkbookId: string
  activeSheetId: string
  sheets: SheetInfo[]
  cells: Record<string, SheetCell>
  selection: RangeSelection
  selections: RangeSelection[]
  conditionalRules: ConditionalRule[]
  freezeRows: number
  freezeColumns: number
  zoom: number
  showFormulas: boolean
  dirtyMutations: Record<string, SheetCell | null>
  saveStatus: 'Saving...' | 'Saved to Cloud' | 'Save failed'
  undoStack: WorkbookCommand[]
  redoStack: WorkbookCommand[]
  remoteCursors: Record<string, { name: string; color: string; cell: CellAddress; sheetId: string }>
  layout: { columnWidths: Record<number, number>; rowHeights: Record<number, number> }

  setActiveWorkbook: (workbookId: string) => void
  setActiveSheet: (sheetId: string) => void
  setSheets: (sheets: SheetInfo[]) => void
  loadWorkbook: (
    workbookId: string,
    sheets: SheetInfo[],
    cells: Record<string, SheetCell>,
    layout?: { columnWidths?: Record<number, number>; rowHeights?: Record<number, number> },
  ) => void
  setSelection: (selection: RangeSelection) => void
  addSelection: (selection: RangeSelection) => void
  clearSelections: () => void
  setCell: (sheetId: string, row: number, column: number, cell: SheetCell) => void
  applyRemoteCell: (sheetId: string, row: number, column: number, cell: SheetCell | null) => void
  setCells: (sheetId: string, changes: Array<{ row: number; column: number; cell: SheetCell | null }>) => void
  deleteCell: (sheetId: string, row: number, column: number) => void
  setCellStyle: (sheetId: string, row: number, column: number, style: CellStyle) => void
  setConditionalRules: (rules: ConditionalRule[]) => void
  setFreezePanes: (rows: number, columns: number) => void
  setZoom: (zoom: number) => void
  setShowFormulas: (show: boolean) => void
  setSaveStatus: (status: WorkbookState['saveStatus']) => void
  markMutation: (address: string, cell: SheetCell | null) => void
  clearDirtyMutations: (expectedMutations?: Record<string, SheetCell | null>) => void
  setRemoteCursor: (socketId: string, cursor: WorkbookState['remoteCursors'][string]) => void
  removeRemoteCursor: (socketId: string) => void
  executeCommand: (command: Omit<WorkbookCommand, 'id' | 'timestamp'>) => void
  setLayout: (layout: { columnWidths?: Record<number, number>; rowHeights?: Record<number, number> }) => void
  undo: () => void
  redo: () => void
  reset: () => void
}

const addressFor = (sheetId: string, row: number, column: number) => `${sheetId}:${row}:${column}`

export const useWorkbookStore = create<WorkbookState>()(devtools((set, get) => ({
  activeWorkbookId: '',
  activeSheetId: '',
  sheets: [],
  cells: {},
  selection: { start: { row: 0, column: 0 }, end: { row: 0, column: 0 } },
  selections: [],
  conditionalRules: [],
  freezeRows: 0,
  freezeColumns: 0,
  zoom: 100,
  showFormulas: false,
  dirtyMutations: {},
  saveStatus: 'Saved to Cloud',
  undoStack: [],
  redoStack: [],
  remoteCursors: {},
  layout: { columnWidths: {}, rowHeights: {} },

  setActiveWorkbook: (activeWorkbookId) => set({ activeWorkbookId }),
  setActiveSheet: (activeSheetId) => set({ activeSheetId }),
  setSheets: (sheets) => set({
    sheets,
    activeSheetId: sheets.find((sheet) => !sheet.isHidden)?.sheetId || '',
  }),
  loadWorkbook: (activeWorkbookId, sheets, cells, layout) => set({
    activeWorkbookId,
    sheets,
    activeSheetId: sheets.find((sheet) => !sheet.isHidden)?.sheetId || '',
    cells,
    dirtyMutations: {},
    saveStatus: 'Saved to Cloud',
    undoStack: [],
    redoStack: [],
    selection: { start: { row: 0, column: 0 }, end: { row: 0, column: 0 } },
    selections: [],
    layout: {
      columnWidths: layout?.columnWidths || {},
      rowHeights: layout?.rowHeights || {},
    },
  }),
  setSelection: (selection) => set({ selection, selections: [selection] }),
  addSelection: (selection) => set((state) => ({ selections: [...state.selections, selection] })),
  clearSelections: () => set({ selections: [] }),
  setCell: (sheetId, row, column, cell) => set((state) => {
    const key = addressFor(sheetId, row, column)
    return {
      cells: { ...state.cells, [key]: cell },
      dirtyMutations: { ...state.dirtyMutations, [`row:${row}:${column}`]: cell },
      saveStatus: 'Saving...',
    }
  }),
  applyRemoteCell: (sheetId, row, column, cell) => set((state) => {
    const key = addressFor(sheetId, row, column)
    const cells = { ...state.cells }
    if (cell === null) delete cells[key]
    else cells[key] = cell
    return { cells }
  }),
  setCells: (sheetId, changes) => set((state) => {
    const cells = { ...state.cells }
    const dirtyMutations = { ...state.dirtyMutations }
    for (const { row, column, cell } of changes) {
      const key = addressFor(sheetId, row, column)
      const address = `row:${row}:${column}`
      if (cell === null) delete cells[key]
      else cells[key] = cell
      dirtyMutations[address] = cell
    }
    return {
      cells,
      dirtyMutations,
      saveStatus: changes.length ? 'Saving...' : state.saveStatus,
    }
  }),
  deleteCell: (sheetId, row, column) => set((state) => {
    const key = addressFor(sheetId, row, column)
    const cells = { ...state.cells }
    delete cells[key]
    return {
      cells,
      dirtyMutations: { ...state.dirtyMutations, [`row:${row}:${column}`]: null },
      saveStatus: 'Saving...',
    }
  }),
  setCellStyle: (sheetId, row, column, style) => set((state) => {
    const key = addressFor(sheetId, row, column)
    const current = state.cells[key] || { v: null, f: '', s: {} }
    const next = { ...current, s: { ...current.s, ...style } }
    return {
      cells: { ...state.cells, [key]: next },
      dirtyMutations: { ...state.dirtyMutations, [`row:${row}:${column}`]: next },
      saveStatus: 'Saving...',
    }
  }),
  setConditionalRules: (conditionalRules) => set({ conditionalRules }),
  setFreezePanes: (freezeRows, freezeColumns) => set({ freezeRows, freezeColumns }),
  setZoom: (zoom) => set({ zoom: Math.min(150, Math.max(50, zoom)) }),
  setShowFormulas: (showFormulas) => set({ showFormulas }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
  markMutation: (address, cell) => set((state) => ({
    dirtyMutations: { ...state.dirtyMutations, [address]: cell },
    saveStatus: 'Saving...',
  })),
  clearDirtyMutations: (expectedMutations) => set((state) => {
    if (!expectedMutations) return { dirtyMutations: {}, saveStatus: 'Saved to Cloud' }
    const dirtyMutations = { ...state.dirtyMutations }
    for (const [address, cell] of Object.entries(expectedMutations)) {
      if (dirtyMutations[address] === cell) delete dirtyMutations[address]
    }
    return {
      dirtyMutations,
      saveStatus: Object.keys(dirtyMutations).length ? state.saveStatus : 'Saved to Cloud',
    }
  }),
  setLayout: (layout) => set((state) => ({
    layout: {
      columnWidths: layout.columnWidths || state.layout.columnWidths,
      rowHeights: layout.rowHeights || state.layout.rowHeights,
    },
  })),
  setRemoteCursor: (socketId, cursor) => set((state) => ({
    remoteCursors: { ...state.remoteCursors, [socketId]: cursor },
  })),
  removeRemoteCursor: (socketId) => set((state) => {
    const remoteCursors = { ...state.remoteCursors }
    delete remoteCursors[socketId]
    return { remoteCursors }
  }),
  executeCommand: (command) => set((state) => {
    const complete: WorkbookCommand = {
      ...command,
      sheetId: command.sheetId || state.activeSheetId,
      id: `${Date.now()}-${state.undoStack.length}`,
      timestamp: Date.now(),
    }
    return {
      undoStack: [...state.undoStack.slice(-99), complete],
      redoStack: [],
    }
  }),
  undo: () => set((state) => {
    const command = state.undoStack[state.undoStack.length - 1]
    if (!command) return state
    const cells = { ...state.cells }
    const dirtyMutations = { ...state.dirtyMutations }
    for (const [address, cell] of Object.entries(command.before.cells)) {
      dirtyMutations[address] = cell
      const match = /^row:(\d+):(\d+)$/.exec(address)
      if (!match) continue
      const cellKey = addressFor(command.sheetId || state.activeSheetId, Number(match[1]), Number(match[2]))
      if (cell === null) delete cells[cellKey]
      else cells[cellKey] = cell
    }
    return {
      ...state,
      cells,
      dirtyMutations,
      saveStatus: 'Saving...',
      layout: command.before.layout
        ? {
            columnWidths: command.before.layout.columnWidths || state.layout.columnWidths,
            rowHeights: command.before.layout.rowHeights || state.layout.rowHeights,
          }
        : state.layout,
      undoStack: state.undoStack.slice(0, -1),
      redoStack: [...state.redoStack, command],
    }
  }),
  redo: () => set((state) => {
    const command = state.redoStack[state.redoStack.length - 1]
    if (!command) return state
    const cells = { ...state.cells }
    const dirtyMutations = { ...state.dirtyMutations }
    for (const [address, cell] of Object.entries(command.after.cells)) {
      dirtyMutations[address] = cell
      const match = /^row:(\d+):(\d+)$/.exec(address)
      if (!match) continue
      const cellKey = addressFor(command.sheetId || state.activeSheetId, Number(match[1]), Number(match[2]))
      if (cell === null) delete cells[cellKey]
      else cells[cellKey] = cell
    }
    return {
      ...state,
      cells,
      dirtyMutations,
      saveStatus: 'Saving...',
      layout: command.after.layout
        ? {
            columnWidths: command.after.layout.columnWidths || state.layout.columnWidths,
            rowHeights: command.after.layout.rowHeights || state.layout.rowHeights,
          }
        : state.layout,
      undoStack: [...state.undoStack, command],
      redoStack: state.redoStack.slice(0, -1),
    }
  }),
  reset: () => set({
    activeWorkbookId: '',
    activeSheetId: '',
    sheets: [],
    cells: {},
    selection: { start: { row: 0, column: 0 }, end: { row: 0, column: 0 } },
    selections: [],
    conditionalRules: [],
    freezeRows: 0,
    freezeColumns: 0,
    zoom: 100,
    showFormulas: false,
    dirtyMutations: {},
    saveStatus: 'Saved to Cloud',
    undoStack: [],
    redoStack: [],
    remoteCursors: {},
    layout: { columnWidths: {}, rowHeights: {} },
  }),
})))
