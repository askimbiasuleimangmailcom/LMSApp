import type { CellAddress } from '../../spreadsheet/workbookStore'
import type { CopilotAction } from './types'

export type ActionGridRow = {
  _id: string
  values: Record<string, unknown>
  metadata?: Record<string, unknown>
}

export type ActionColumn = {
  key: string
  label: string
  type: 'text' | 'number' | 'date' | 'boolean'
  _id: string
  required: boolean
}

export type CopilotExecutionContext = {
  rows: ActionGridRow[]
  columns: ActionColumn[]
  selectedRange: { start: CellAddress; end: CellAddress }
  ensureRange?: (
    rowCount: number,
    columnCount: number,
    values: unknown[][],
    start: CellAddress
  ) => Promise<{
    rows: ActionGridRow[]
    columns: ActionColumn[]
  }>
  setRows: (updater: (current: ActionGridRow[]) => ActionGridRow[]) => void
  updateCell: (rowId: string, columnKey: string, value: unknown) => Promise<void>
  addConditionalRule: (range: { start: CellAddress; end: CellAddress }, rule: NonNullable<CopilotAction['rule']>) => void
  addRow: () => Promise<void>
  addColumn: () => Promise<void>
  deleteRow: (rowId: string) => Promise<void>
  openChart: (chartType: NonNullable<CopilotAction['chartType']>, range: string, title?: string) => void
  openPivot: (config: NonNullable<CopilotAction['pivot']>, range: string) => void
}

const columnNameToIndex = (letters: string): number => {
  let result = 0
  for (const character of letters.toUpperCase()) result = result * 26 + character.charCodeAt(0) - 64
  return result - 1
}

export const parseRange = (range: string) => {
  const match = /^([A-Z]+)(\d+)(?:\:([A-Z]+)(\d+))?$/i.exec(range.trim())
  if (!match) return null
  const start = { row: Number(match[2]) - 1, column: columnNameToIndex(match[1]) }
  const end = match[3]
    ? { row: Number(match[4]) - 1, column: columnNameToIndex(match[3]) }
    : start
  return {
    start,
    end: {
      row: Math.max(start.row, end.row),
      column: Math.max(start.column, end.column),
    },
  }
}

export const executeCopilotActions = async (
  actions: CopilotAction[],
  context: CopilotExecutionContext
): Promise<{ applied: number; labels: string[] }> => {
  let applied = 0
  const labels: string[] = []

  for (const action of actions) {
    if (action.type === 'addRow') {
      await context.addRow()
      applied += 1
      labels.push('Added a row')
      continue
    }
    if (action.type === 'addColumn') {
      await context.addColumn()
      applied += 1
      labels.push('Added a column')
      continue
    }

    const range = action.range ? parseRange(action.range) : context.selectedRange
    if (!range) continue

    if (action.type === 'setRange' || action.type === 'clearRange') {
      if (action.type === 'setRange' && context.ensureRange) {
        const values = action.values || []
        const rowCount = range.end.row + 1
        const columnCount = range.end.column + 1
        const rangeRows = range.end.row - range.start.row + 1
        const rangeColumns = range.end.column - range.start.column + 1
        if (rangeRows > 100 || rangeColumns > 50 || rangeRows * rangeColumns > 5000) {
          throw new Error('AI table output is limited to 100 rows, 50 columns, and 5,000 cells.')
        }
        if (values.length > rangeRows || values.some((row) => row.length > rangeColumns)) {
          throw new Error('AI table values do not fit within the requested spreadsheet range.')
        }
        const expanded = await context.ensureRange(rowCount, columnCount, values, range.start)
        context.rows = expanded.rows
        context.columns = expanded.columns
      }
      for (let rowIndex = range.start.row; rowIndex <= range.end.row; rowIndex += 1) {
        for (let columnIndex = range.start.column; columnIndex <= range.end.column; columnIndex += 1) {
          const row = context.rows[rowIndex]
          const column = context.columns[columnIndex]
          if (!row || !column) continue
          const value = action.type === 'clearRange'
            ? ''
            : action.values?.[rowIndex - range.start.row]?.[columnIndex - range.start.column]
          if (value !== undefined) await context.updateCell(row._id, column.key, value)
        }
      }
      applied += 1
      labels.push(action.type === 'clearRange' ? 'Cleared the selected range' : 'Wrote the proposed range')
    }

    if (action.type === 'formulaFill' && action.formula) {
      for (let rowIndex = range.start.row; rowIndex <= range.end.row; rowIndex += 1) {
        for (let columnIndex = range.start.column; columnIndex <= range.end.column; columnIndex += 1) {
          const row = context.rows[rowIndex]
          const column = context.columns[columnIndex]
          if (!row || !column) continue
          const formula = action.formula.replace(/([A-Z]+)(\d+)/gi, (_match, letters: string, rowText: string) => {
            if (action.formula?.includes('$')) {
              if (/^\$[A-Z]+\$[0-9]+$/i.test(_match)) return _match
              if (/^\$[A-Z]+[0-9]+$/i.test(_match)) return _match
              if (/^[A-Z]+\$[0-9]+$/i.test(_match)) return _match
            }
            const sourceRow = Number(rowText) - 1
            const sourceColumn = columnNameToIndex(letters)
            const rowOffset = rowIndex - range.start.row
            const columnOffset = columnIndex - range.start.column
            const nextRow = sourceRow + rowOffset
            const nextColumn = sourceColumn + columnOffset
            let nextLetters = ''
            let value = nextColumn + 1
            while (value > 0) {
              value -= 1
              nextLetters = String.fromCharCode(65 + (value % 26)) + nextLetters
              value = Math.floor(value / 26)
            }
            return `${nextLetters}${nextRow + 1}`
          })
          await context.updateCell(row._id, column.key, formula)
        }
      }
      applied += 1
      labels.push('Filled formulas with relative references')
    }

    if (action.type === 'cleanData' && action.operations) {
      for (let rowIndex = range.start.row; rowIndex <= range.end.row; rowIndex += 1) {
        const row = context.rows[rowIndex]
        if (!row) continue
        for (let columnIndex = range.start.column; columnIndex <= range.end.column; columnIndex += 1) {
          const column = context.columns[columnIndex]
          if (!column) continue
          let value = row.values[column.key]
          if (typeof value === 'string') {
            let textValue: string = value
            if (action.operations.includes('trim')) textValue = textValue.trim()
            if (action.operations.includes('titleCase')) textValue = textValue.toLowerCase().replace(/\b\w/g, (character: string) => character.toUpperCase())
            if (action.operations.includes('upperCase')) textValue = textValue.toUpperCase()
            if (action.operations.includes('lowerCase')) textValue = textValue.toLowerCase()
            if (action.operations.includes('dateFormat') && /^\d{4}-\d{2}-\d{2}$/.test(textValue)) {
              const date = new Date(`${textValue}T00:00:00.000Z`)
              if (!Number.isNaN(date.getTime())) value = date.toLocaleDateString('en-GB')
            }
            if (!action.operations.includes('dateFormat')) value = textValue
          }
          await context.updateCell(row._id, column.key, value)
        }
      }
      if (action.operations.includes('removeDuplicates')) {
        const seen = new Set<string>()
        const duplicates: string[] = []
        for (const row of context.rows) {
            const signature = JSON.stringify(row.values)
            if (seen.has(signature)) {
              duplicates.push(row._id)
              continue
            }
            seen.add(signature)
        }
        for (const rowId of duplicates) await context.deleteRow(rowId)
        context.setRows((current) => current.filter((row) => !duplicates.includes(row._id)))
      }
      applied += 1
      labels.push('Cleaned and standardized data')
    }

    if (action.type === 'conditionalFormat' && action.rule) {
      context.addConditionalRule(range, action.rule)
      applied += 1
      labels.push('Applied conditional formatting')
    }

    if (action.type === 'chart') {
      context.openChart(action.chartType || 'bar', action.range || 'A1:B10', action.title)
      applied += 1
      labels.push(`Prepared ${action.chartType || 'bar'} chart`)
    }

    if (action.type === 'pivot') {
      context.openPivot(action.pivot || { rows: [], columns: [], values: [], filters: [] }, action.range || 'A1:D25')
      applied += 1
      labels.push('Prepared pivot table configuration')
    }

    if (action.type === 'sort') {
      const columnIndex = action.column || 0
      context.setRows((current) =>
        [...current].sort((first, second) => {
          const firstColumn = context.columns[columnIndex]?.key
          const secondColumn = context.columns[columnIndex]?.key
          if (!firstColumn || !secondColumn) return 0
          const a = String(first.values[firstColumn] ?? '')
          const b = String(second.values[secondColumn] ?? '')
          return action.direction === 'desc' ? b.localeCompare(a) : a.localeCompare(b)
        })
      )
      applied += 1
      labels.push(`Sorted ${action.direction === 'desc' ? 'descending' : 'ascending'}`)
    }
  }

  return { applied, labels }
}
