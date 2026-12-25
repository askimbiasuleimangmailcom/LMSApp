import type { CopilotContext } from './types'

export type GridContextInput = {
  headers: string[]
  rows: unknown[][]
  selectedRange: string
  sheetName: string
}

const inferType = (values: unknown[]): 'text' | 'number' | 'date' | 'boolean' => {
  const populated = values.filter((value) => value !== '' && value !== null && value !== undefined).slice(0, 50)
  if (!populated.length) return 'text'
  if (populated.every((value) => typeof value === 'boolean')) return 'boolean'
  if (populated.every((value) => typeof value === 'number' || (typeof value === 'string' && /^[-+]?\d*\.?\d+$/.test(value)))) return 'number'
  if (populated.every((value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))) return 'date'
  return 'text'
}

export function extractCopilotContext(input: GridContextInput): CopilotContext {
  const columnCount = input.headers.length
  const inferredTypes = Array.from({ length: columnCount }, (_, columnIndex) =>
    inferType(input.rows.slice(0, 20).map((row) => row[columnIndex]))
  )
  return {
    headers: input.headers,
    inferredTypes,
    selectedRange: input.selectedRange,
    sampleRows: input.rows.slice(0, 20),
    sheetName: input.sheetName,
  }
}
