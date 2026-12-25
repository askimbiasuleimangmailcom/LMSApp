import type { GridAddress, GridRange } from './types'

export const normalizeRange = (range: GridRange): GridRange => ({
  start: {
    row: Math.min(range.start.row, range.end.row),
    column: Math.min(range.start.column, range.end.column),
  },
  end: {
    row: Math.max(range.start.row, range.end.row),
    column: Math.max(range.start.column, range.end.column),
  },
})

export const addressInRange = (address: GridAddress, range: GridRange | null): boolean => {
  if (!range) return false
  const normalized = normalizeRange(range)
  return address.row >= normalized.start.row &&
    address.row <= normalized.end.row &&
    address.column >= normalized.start.column &&
    address.column <= normalized.end.column
}

export const rangeAddress = (range: GridRange): string => {
  const columnName = (index: number) => {
    let value = index + 1
    let name = ''
    while (value > 0) {
      value -= 1
      name = String.fromCharCode(65 + (value % 26)) + name
      value = Math.floor(value / 26)
    }
    return name
  }
  const normalized = normalizeRange(range)
  const start = `${columnName(normalized.start.column)}${normalized.start.row + 1}`
  const end = `${columnName(normalized.end.column)}${normalized.end.row + 1}`
  return start === end ? start : `${start}:${end}`
}
