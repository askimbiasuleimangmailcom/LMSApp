import { useCallback, useState } from 'react'
import type { GridAddress, GridRange } from './types'
import { normalizeRange } from './selection'

export function useAdvancedSelection(
  activeAddress: GridAddress,
  setActiveAddress: (address: GridAddress) => void,
  range: GridRange | null,
  setRange: (range: GridRange | null) => void,
  rowCount: number,
  columnCount: number,
  getCell: (row: number, column: number) => unknown,
) {
  const [extendMode, setExtendMode] = useState(false)

  const getCorners = useCallback((selection: GridRange) => {
    const normalized = normalizeRange(selection)
    return [
      normalized.start,
      { row: normalized.start.row, column: normalized.end.column },
      normalized.end,
      { row: normalized.end.row, column: normalized.start.column },
    ]
  }, [])

  const cycleCorner = useCallback(() => {
    if (!range) return
    const corners = getCorners(range)
    const currentIndex = corners.findIndex((corner) =>
      corner.row === activeAddress.row && corner.column === activeAddress.column
    )
    setActiveAddress(corners[(currentIndex + 1) % corners.length])
  }, [activeAddress, getCorners, range, setActiveAddress])

  const selectDataRegion = useCallback(() => {
    const isBlank = (row: number, column: number) => {
      const value = getCell(row, column)
      return value === '' || value === null || value === undefined
    }
    if (isBlank(activeAddress.row, activeAddress.column)) {
      setRange({ start: activeAddress, end: activeAddress })
      return
    }

    let top = activeAddress.row
    let bottom = activeAddress.row
    let left = activeAddress.column
    let right = activeAddress.column
    const rowHasData = (row: number) => {
      for (let column = left; column <= right; column += 1) {
        if (!isBlank(row, column)) return true
      }
      return false
    }
    const columnHasData = (column: number) => {
      for (let row = top; row <= bottom; row += 1) {
        if (!isBlank(row, column)) return true
      }
      return false
    }
    let expanded = true
    while (expanded) {
      expanded = false
      while (top > 0 && rowHasData(top - 1)) {
        top -= 1
        expanded = true
      }
      while (bottom < rowCount - 1 && rowHasData(bottom + 1)) {
        bottom += 1
        expanded = true
      }
      while (left > 0 && columnHasData(left - 1)) {
        left -= 1
        expanded = true
      }
      while (right < columnCount - 1 && columnHasData(right + 1)) {
        right += 1
        expanded = true
      }
    }
    setRange({ start: { row: top, column: left }, end: { row: bottom, column: right } })
  }, [activeAddress, columnCount, getCell, rowCount, setRange])

  const cycleInsideRange = useCallback((
    key: 'Enter' | 'Tab',
    shift: boolean,
  ) => {
    if (!range) return false
    const normalized = normalizeRange(range)
    let nextRow = Math.max(normalized.start.row, Math.min(normalized.end.row, activeAddress.row))
    let nextColumn = Math.max(normalized.start.column, Math.min(normalized.end.column, activeAddress.column))
    if (key === 'Enter') {
      nextRow += shift ? -1 : 1
      if (nextRow > normalized.end.row) {
        nextRow = normalized.start.row
        nextColumn = nextColumn === normalized.end.column ? normalized.start.column : nextColumn + 1
      }
      if (nextRow < normalized.start.row) {
        nextRow = normalized.end.row
        nextColumn = nextColumn === normalized.start.column ? normalized.end.column : nextColumn - 1
      }
    } else {
      nextColumn += shift ? -1 : 1
      if (nextColumn > normalized.end.column) {
        nextColumn = normalized.start.column
        nextRow = nextRow === normalized.end.row ? normalized.start.row : nextRow + 1
      }
      if (nextColumn < normalized.start.column) {
        nextColumn = normalized.end.column
        nextRow = nextRow === normalized.start.row ? normalized.end.row : nextRow - 1
      }
    }
    setActiveAddress({ row: nextRow, column: nextColumn })
    return true
  }, [activeAddress, range, setActiveAddress])

  const toggleExtendMode = useCallback(() => setExtendMode((current) => !current), [])

  return {
    extendMode,
    toggleExtendMode,
    cycleCorner,
    selectDataRegion,
    cycleInsideRange,
  }
}
