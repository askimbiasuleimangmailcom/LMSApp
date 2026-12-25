import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GridRange } from './types'

type Dimensions = {
  columnWidths: Record<number, number>
  rowHeights: Record<number, number>
}

export function useGridResizing(
  defaultRowHeight = 38,
  onPersist?: (dimensions: Dimensions) => void,
  initialColumnWidths: Record<number, number> = {},
  initialRowHeights: Record<number, number> = {},
) {
  const [columnWidths, setColumnWidths] = useState<Record<number, number>>(initialColumnWidths)
  const [rowHeights, setRowHeights] = useState<Record<number, number>>(initialRowHeights)
  const dimensionsRef = useRef({ columnWidths: initialColumnWidths, rowHeights: initialRowHeights })
  const initialColumnWidthsKey = JSON.stringify(initialColumnWidths)
  const initialRowHeightsKey = JSON.stringify(initialRowHeights)

  useEffect(() => {
    const next = JSON.parse(initialColumnWidthsKey) as Record<number, number>
    dimensionsRef.current = { ...dimensionsRef.current, columnWidths: next }
    setColumnWidths(next)
  }, [initialColumnWidthsKey])

  useEffect(() => {
    const next = JSON.parse(initialRowHeightsKey) as Record<number, number>
    dimensionsRef.current = { ...dimensionsRef.current, rowHeights: next }
    setRowHeights(next)
  }, [initialRowHeightsKey])

  const commitDimensions = useCallback(() => {
    onPersist?.({
      columnWidths: { ...dimensionsRef.current.columnWidths },
      rowHeights: { ...dimensionsRef.current.rowHeights },
    })
  }, [onPersist])

  const setUniformColumnWidths = useCallback((columns: number[], width: number, persist = true) => {
    const next = { ...dimensionsRef.current.columnWidths }
    columns.forEach((column) => { next[column] = Math.min(2000, Math.max(70, width)) })
    dimensionsRef.current = { ...dimensionsRef.current, columnWidths: next }
    setColumnWidths(next)
    if (persist) commitDimensions()
  }, [commitDimensions])

  const setUniformRowHeights = useCallback((rows: number[], height: number, persist = true) => {
    const next = { ...dimensionsRef.current.rowHeights }
    rows.forEach((row) => { next[row] = Math.min(1000, Math.max(24, height)) })
    dimensionsRef.current = { ...dimensionsRef.current, rowHeights: next }
    setRowHeights(next)
    if (persist) commitDimensions()
  }, [commitDimensions])

  const fitColumns = useCallback((
    columns: number[],
    measure: (column: number) => number,
  ) => {
    const next = { ...dimensionsRef.current.columnWidths }
    columns.forEach((column) => {
      next[column] = Math.min(500, Math.max(90, measure(column) * 8))
    })
    dimensionsRef.current = { ...dimensionsRef.current, columnWidths: next }
    setColumnWidths(next)
    commitDimensions()
  }, [commitDimensions])

  const fitRows = useCallback((
    rows: number[],
    measure: (row: number) => number,
  ) => {
    const next = { ...dimensionsRef.current.rowHeights }
    rows.forEach((row) => {
      next[row] = Math.min(180, Math.max(defaultRowHeight, measure(row) * 18))
    })
    dimensionsRef.current = { ...dimensionsRef.current, rowHeights: next }
    setRowHeights(next)
    commitDimensions()
  }, [commitDimensions, defaultRowHeight])

  const getColumnWidth = useCallback((column: number, fallback: number) =>
    columnWidths[column] || fallback, [columnWidths])

  const getRowHeight = useCallback((row: number) =>
    rowHeights[row] || defaultRowHeight, [defaultRowHeight, rowHeights])

  const selectedColumnIndexes = useMemo(() => (
    range: GridRange | null,
  ) => {
    if (!range) return []
    const normalized = {
      startColumn: Math.min(range.start.column, range.end.column),
      endColumn: Math.max(range.start.column, range.end.column),
    }
    return Array.from(
      { length: normalized.endColumn - normalized.startColumn + 1 },
      (_, offset) => normalized.startColumn + offset,
    )
  }, [])

  const selectedRowIndexes = useMemo(() => (
    range: GridRange | null,
  ) => {
    if (!range) return []
    const first = Math.min(range.start.row, range.end.row)
    const last = Math.max(range.start.row, range.end.row)
    return Array.from({ length: last - first + 1 }, (_, offset) => first + offset)
  }, [])

  return {
    columnWidths,
    rowHeights,
    setColumnWidths,
    setRowHeights,
    setUniformColumnWidths,
    setUniformRowHeights,
    commitDimensions,
    fitColumns,
    fitRows,
    getColumnWidth,
    getRowHeight,
    selectedColumnIndexes,
    selectedRowIndexes,
  }
}
