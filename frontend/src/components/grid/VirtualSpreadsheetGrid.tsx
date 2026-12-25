import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent, CSSProperties } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { GridAddress, GridColumn, GridRange, PasteSpecialMode } from './types'
import { addressInRange, normalizeRange, rangeAddress } from './selection'
import { fillSequence, flashFillPattern, shiftFormula } from './fillHandle'
import { useGridResizing } from './useGridResizing'
import { useAdvancedSelection } from './useAdvancedSelection'

export type VirtualSpreadsheetGridProps = {
  columns: GridColumn[]
  getCell: (row: number, column: number) => string | number | boolean | null
  getStyle?: (row: number, column: number) => Record<string, unknown> | undefined
  getComment?: (row: number, column: number) => string | undefined
  onCellChange: (row: number, column: number, value: unknown) => Promise<void> | void
  onBulkCellChange?: (changes: Array<{ row: number; column: number; value: unknown }>) => Promise<void> | void
  onActionError?: (message: string) => void
  onRowDelete?: (row: number) => void
  onColumnDelete?: (column: number) => void
  onRowInsert?: (row: number) => void
  onColumnInsert?: (column: number) => void
  onSort?: (column: number, direction: 'asc' | 'desc') => void
  onComment?: (address: GridAddress) => void
  onValidation?: (address: GridAddress) => void
  onRangeChange?: (range: GridRange) => void
  freezeRows?: number
  freezeColumns?: number
  zoom?: number
  rowCount?: number
  columnCount?: number
  readOnly?: boolean
  onColumnRename?: (column: number, label: string) => void
  onColumnTypeChange?: (column: number, type: GridColumn['type']) => void
  onColumnRequiredChange?: (column: number, required: boolean) => void
  onDimensionsChange?: (dimensions: { columnWidths: Record<number, number>; rowHeights: Record<number, number> }) => void
  initialColumnWidths?: Record<number, number>
  initialRowHeights?: Record<number, number>
  hiddenRows?: number[]
}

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

const EMPTY_HIDDEN_ROWS: number[] = []

export function VirtualSpreadsheetGrid({
  columns,
  getCell,
  getStyle,
  getComment,
  onCellChange,
  onBulkCellChange,
  onActionError,
  onRowDelete,
  onColumnDelete,
  onRowInsert,
  onColumnInsert,
  onSort,
  onComment,
  onValidation,
  onRangeChange,
  freezeRows = 0,
  freezeColumns = 0,
  zoom = 100,
  rowCount = 100000,
  readOnly = false,
  onColumnRename,
  onColumnTypeChange,
  onColumnRequiredChange,
  onDimensionsChange,
  initialColumnWidths = {},
  initialRowHeights = {},
  hiddenRows = EMPTY_HIDDEN_ROWS,
}: VirtualSpreadsheetGridProps) {
  const [range, setRange] = useState<GridRange | null>(null)
  const [active, setActive] = useState<GridAddress>({ row: 0, column: 0 })
  const [multiRanges, setMultiRanges] = useState<GridRange[]>([])
  const [editing, setEditing] = useState<GridAddress | null>(null)
  const [draft, setDraft] = useState('')
  const [dragSelecting, setDragSelecting] = useState(false)
  const [fillDragging, setFillDragging] = useState(false)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  const [pasteModal, setPasteModal] = useState<{ open: boolean; text: string }>({ open: false, text: '' })
  const resizing = useGridResizing(38, onDimensionsChange, initialColumnWidths, initialRowHeights)
  const { columnWidths, rowHeights, setUniformColumnWidths, setUniformRowHeights, commitDimensions, fitColumns, fitRows, getColumnWidth, getRowHeight } = resizing
  const [contextFilter, setContextFilter] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const activeCellRef = useRef<HTMLDivElement>(null)
  const [visibleRows, setVisibleRows] = useState(50)
  const hiddenRowsSet = useMemo(() => new Set(hiddenRows), [hiddenRows])
  const visibleRowIndexes = useMemo(() => (
    hiddenRowsSet.size
      ? Array.from({ length: rowCount }, (_, row) => row).filter((row) => !hiddenRowsSet.has(row))
      : null
  ), [hiddenRowsSet, rowCount])
  const rowIndexForVirtualIndex = (index: number) => visibleRowIndexes?.[index] ?? index

  const rowVirtualizer = useVirtualizer({
    count: visibleRowIndexes?.length ?? rowCount,
    getScrollElement: () => rootRef.current,
    estimateSize: (index) => getRowHeight(rowIndexForVirtualIndex(index)),
    overscan: 12,
  })

  const defaultColumnWidth = (index: number) => getColumnWidth(index, columns[index]?.width || 150)
  const columnVirtualizer = useVirtualizer({
    count: Math.max(columns.length, 1000),
    horizontal: true,
    getScrollElement: () => rootRef.current,
    estimateSize: (index) => defaultColumnWidth(index),
    overscan: 8,
  })

  useEffect(() => {
    rowVirtualizer.measure()
  }, [rowHeights, rowVirtualizer, visibleRowIndexes])

  useEffect(() => {
    columnVirtualizer.measure()
  }, [columnWidths, columnVirtualizer])

  useEffect(() => {
    setVisibleRows(rowVirtualizer.getVirtualItems().length + 50)
  }, [rowVirtualizer])

  useEffect(() => {
    if (!editing) activeCellRef.current?.focus()
  }, [active, editing])

  useEffect(() => {
    if (range) onRangeChange?.(range)
  }, [range, onRangeChange])

  const normalizedRange = useMemo(() => range ? normalizeRange(range) : null, [range])
  const advancedSelection = useAdvancedSelection(
    active,
    setActive,
    range,
    setRange,
    rowCount,
    Math.max(columns.length, 1000),
    (row, column) => getCell(row, column),
  )
  const selectedCount = useMemo(() => {
    if (!normalizedRange) return 0
    return (normalizedRange.end.row - normalizedRange.start.row + 1) *
      (normalizedRange.end.column - normalizedRange.start.column + 1)
  }, [normalizedRange])

  const openPasteModal = (text: string) => setPasteModal({ open: true, text })

  const commitChanges = async (changes: Array<{ row: number; column: number; value: unknown }>) => {
    if (onBulkCellChange) {
      await onBulkCellChange(changes)
      return
    }
    for (const change of changes) {
      await onCellChange(change.row, change.column, change.value)
    }
  }

  const applyPaste = async (mode: PasteSpecialMode) => {
    const matrix = pasteModal.text.replace(/\r/g, '').split('\n').filter(Boolean).map((line) => line.split('\t'))
    if (!matrix.length) {
      setPasteModal({ open: false, text: '' })
      return
    }
    const source = mode === 'transpose'
      ? matrix[0].map((_, columnIndex) => matrix.map((row) => row[columnIndex]))
      : matrix
    const changes: Array<{ row: number; column: number; value: unknown }> = []
    for (let rowOffset = 0; rowOffset < source.length; rowOffset += 1) {
      for (let columnOffset = 0; columnOffset < source[rowOffset].length; columnOffset += 1) {
        const row = active.row + rowOffset
        const column = active.column + columnOffset
        const raw = source[rowOffset][columnOffset]
        if (mode === 'formats') continue
        if (mode === 'formulas') {
          if (!String(raw).startsWith('=')) continue
        }
        changes.push({ row, column, value: raw })
        if (changes.length > 5000) {
          onActionError?.('A single paste cannot edit more than 5,000 cells.')
          return
        }
      }
    }
    if (!changes.length) {
      setPasteModal({ open: false, text: '' })
      return
    }
    try {
      await commitChanges(changes)
      setPasteModal({ open: false, text: '' })
    } catch (error) {
      onActionError?.(error instanceof Error ? error.message : 'The pasted cells could not be saved.')
    }
  }

  const handlePaste = async (event: ClipboardEvent) => {
    event.preventDefault()
    openPasteModal(event.clipboardData.getData('text/plain'))
  }

  const handleCopy = (event: ClipboardEvent) => {
    if (!normalizedRange) return
    const lines: string[] = []
    for (let row = normalizedRange.start.row; row <= normalizedRange.end.row; row += 1) {
      const values: string[] = []
      for (let column = normalizedRange.start.column; column <= normalizedRange.end.column; column += 1) {
        values.push(String(getCell(row, column) ?? ''))
      }
      lines.push(values.join('\t'))
    }
    event.clipboardData.setData('text/plain', lines.join('\n'))
    event.preventDefault()
  }

  const startEditing = (address: GridAddress) => {
    if (readOnly) return
    setEditing(address)
    setDraft(String(getCell(address.row, address.column) ?? ''))
  }

  const commitEditing = async () => {
    if (!editing) return
    await onCellChange(editing.row, editing.column, draft)
    setEditing(null)
  }

  const fillSelection = async (address: GridAddress) => {
    if (readOnly) return
    const sourceValue = editing
      ? draft
      : String(getCell(address.row, address.column) ?? '')
    const selectedRanges = normalizedRange
      ? [normalizedRange, ...multiRanges.map(normalizeRange)]
      : [{ start: address, end: address }]
    const changes: Array<{ row: number; column: number; value: unknown }> = []
    const seen = new Set<string>()
    for (const selectedRange of selectedRanges) {
      for (let row = selectedRange.start.row; row <= selectedRange.end.row; row += 1) {
        for (let column = selectedRange.start.column; column <= selectedRange.end.column; column += 1) {
          const key = `${row}:${column}`
          if (seen.has(key)) continue
          seen.add(key)
          if (seen.size > 5000) {
            onActionError?.('A single fill cannot edit more than 5,000 cells.')
            return
          }
          const value = typeof sourceValue === 'string' && sourceValue.startsWith('=')
            ? shiftFormula(sourceValue, row - address.row, column - address.column)
            : sourceValue
          changes.push({ row, column, value })
        }
      }
    }
    try {
      await commitChanges(changes)
      setEditing(null)
    } catch (error) {
      onActionError?.(error instanceof Error ? error.message : 'The selected cells could not be filled.')
    }
  }

  const cancelEditing = () => setEditing(null)

  const beginFill = () => setFillDragging(true)

  const finishFill = async (target: GridAddress) => {
    if (!fillDragging || !normalizedRange) return
    setFillDragging(false)
    const sourceValues: unknown[] = []
    for (let row = normalizedRange.start.row; row <= normalizedRange.end.row; row += 1) {
      sourceValues.push(getCell(row, normalizedRange.start.column))
    }
    const sourceLength = Math.max(1, normalizedRange.end.row - normalizedRange.start.row + 1)
    const targetLength = target.row - normalizedRange.end.row
    if (targetLength <= 0) return
    const filled = fillSequence(sourceValues, targetLength)
    for (let index = 0; index < filled.length; index += 1) {
      const row = normalizedRange.end.row + index + 1
      const value = filled[index]
      if (typeof value === 'string' && value.startsWith('=')) {
        await onCellChange(row, normalizedRange.start.column, shiftFormula(value, sourceLength + index, 0))
      } else {
        await onCellChange(row, normalizedRange.start.column, value)
      }
    }
  }

  const flashFill = async () => {
    if (!normalizedRange) return
    const source: unknown[] = []
    for (let row = normalizedRange.start.row; row <= normalizedRange.end.row; row += 1) {
      source.push(getCell(row, normalizedRange.start.column))
    }
    const filled = flashFillPattern(source, Math.max(1, visibleRows - normalizedRange.end.row))
    for (let index = 0; index < filled.length; index += 1) {
      await onCellChange(normalizedRange.end.row + index + 1, normalizedRange.start.column, filled[index])
    }
  }

  const handleKeyDown = (event: KeyboardEvent, address: GridAddress) => {
    if (editing?.row === address.row && editing.column === address.column) return
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      void fillSelection(address)
      return
    }
    if (!readOnly && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      startEditing(address)
      setDraft(event.key)
      return
    }
    if (event.key === 'F8') {
      event.preventDefault()
      advancedSelection.toggleExtendMode()
      return
    }
    if (event.ctrlKey && event.key === '.') {
      event.preventDefault()
      advancedSelection.cycleCorner()
      return
    }
    if (event.ctrlKey && event.shiftKey && event.key === '*') {
      event.preventDefault()
      advancedSelection.selectDataRegion()
      return
    }
    if (event.altKey && event.key === ';') {
      event.preventDefault()
      if (normalizedRange) {
        const selectedRanges = [normalizedRange, ...multiRanges.map(normalizeRange)]
        const visibleRanges = selectedRanges.flatMap((selectedRange) => {
          const ranges: GridRange[] = []
          let startRow: number | null = null
          let endRow: number | null = null
          const flush = () => {
            if (startRow === null || endRow === null) return
            ranges.push({
              start: { row: startRow, column: selectedRange.start.column },
              end: { row: endRow, column: selectedRange.end.column },
            })
            startRow = null
            endRow = null
          }
          for (let row = selectedRange.start.row; row <= selectedRange.end.row; row += 1) {
            if (hiddenRowsSet.has(row)) {
              flush()
              continue
            }
            if (startRow === null) startRow = row
            endRow = row
          }
          flush()
          return ranges
        })
        if (visibleRanges.length) {
          setRange(visibleRanges[0])
          setMultiRanges(visibleRanges.slice(1))
          setActive(visibleRanges[0].start)
        }
      }
      return
    }
    if (event.key === 'Escape') {
      if (editing) cancelEditing()
      return
    }
    if (event.key === 'F2') {
      event.preventDefault()
      startEditing(address)
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      if (!readOnly) void onCellChange(address.row, address.column, '')
      return
    }
    if (event.ctrlKey || event.metaKey) {
      if (event.key.toLowerCase() === 'e') {
        event.preventDefault()
        void flashFill()
        return
      }
    }

    if (normalizedRange && (
      (normalizedRange.end.row > normalizedRange.start.row || normalizedRange.end.column > normalizedRange.start.column)
    )) {
      if (event.key === 'Enter') {
        event.preventDefault()
        advancedSelection.cycleInsideRange('Enter', event.shiftKey)
        return
      }
      if (event.key === 'Tab') {
        event.preventDefault()
        advancedSelection.cycleInsideRange('Tab', event.shiftKey)
        return
      }
    }

    let nextRow = address.row
    let nextColumn = address.column
    if (event.key === 'ArrowLeft') nextColumn -= 1
    else if (event.key === 'ArrowRight' || event.key === 'Tab') nextColumn += 1
    else if (event.key === 'ArrowUp') nextRow -= 1
    else if (event.key === 'ArrowDown' || event.key === 'Enter') nextRow += 1
    else return
    event.preventDefault()
    if (event.ctrlKey) {
      if (event.key === 'ArrowLeft') while (nextColumn > 0 && getCell(address.row, nextColumn - 1) !== '') nextColumn -= 1
      if (event.key === 'ArrowRight') while (nextColumn < columns.length - 1 && getCell(address.row, nextColumn + 1) !== '') nextColumn += 1
      if (event.key === 'ArrowUp') while (nextRow > 0 && getCell(nextRow - 1, address.column) !== '') nextRow -= 1
      if (event.key === 'ArrowDown') while (nextRow < rowCount - 1 && getCell(nextRow + 1, address.column) !== '') nextRow += 1
    }
    const next = { row: Math.max(0, nextRow), column: Math.max(0, nextColumn) }
    setActive(next)
    if (advancedSelection.extendMode && range) {
      setRange({ start: range.start, end: next })
    } else {
      setRange({ start: next, end: next })
    }
  }

  const contextAction = (action: 'sort-asc' | 'sort-desc') => {
    onSort?.(active.column, action === 'sort-asc' ? 'asc' : 'desc')
  }

  const rowVirtualItems = rowVirtualizer.getVirtualItems()
  const columnVirtualItems = columnVirtualizer.getVirtualItems()
  const columnOffsets = columnVirtualItems.map((item) => item.start)

  return (
    <div
      ref={rootRef}
      className="virtual-sheet"
      style={{ '--sheet-zoom': zoom / 100 } as CSSProperties}
      onContextMenu={(event) => {
        event.preventDefault()
        setContextMenu({ x: event.clientX, y: event.clientY })
      }}
    >
      <button
        type="button"
        className="virtual-sheet-corner"
        title="Select all rows and columns"
        aria-label="Select all rows and columns"
        onClick={() => {
          setMultiRanges([])
          setActive({ row: 0, column: 0 })
          setRange({
            start: { row: 0, column: 0 },
            end: { row: rowCount - 1, column: Math.max(columns.length - 1, 999) },
          })
        }}
      />
      <div className="virtual-column-headers" style={{ height: 64 }}>
        {columnVirtualItems.map((virtualColumn) => {
          const index = virtualColumn.index
          const column = columns[index]
          const width = defaultColumnWidth(index)
          return (
            <div
              key={virtualColumn.key}
              className="virtual-column-header"
              style={{ width, transform: `translateX(${virtualColumn.start}px)` }}
              onMouseDown={(event) => {
                const startColumn = event.shiftKey && normalizedRange &&
                  normalizedRange.start.row === 0 &&
                  normalizedRange.end.row === rowCount - 1
                  ? range?.start.column ?? index
                  : index
                setMultiRanges([])
                setActive({ row: 0, column: index })
                setRange({
                  start: { row: 0, column: startColumn },
                  end: { row: rowCount - 1, column: index },
                })
              }}
              onDoubleClick={() => {
                const selectedColumns = normalizedRange &&
                  normalizedRange.start.row === 0 &&
                  normalizedRange.end.row === rowCount - 1 &&
                  index >= normalizedRange.start.column &&
                  index <= normalizedRange.end.column
                  ? resizing.selectedColumnIndexes(normalizedRange)
                  : [index]
                fitColumns(selectedColumns, (columnIndex) => {
                  let longest = String(columns[columnIndex]?.label || '').length
                  for (let row = 0; row < Math.min(rowCount, 500); row += 1) {
                    longest = Math.max(longest, String(getCell(row, columnIndex) ?? '').length)
                  }
                  return longest
                })
              }}
            >
              <span>{columnName(index)}</span>
              {onColumnRename ? (
                <input
                  className="virtual-column-name-input"
                  defaultValue={column?.label || ''}
                  aria-label={`Rename column ${columnName(index)}`}
                  disabled={readOnly}
                  onMouseDown={(event) => event.stopPropagation()}
                  onBlur={(event) => {
                    const label = event.target.value.trim()
                    if (label && label !== column?.label) onColumnRename(index, label)
                  }}
                />
              ) : (
                <strong>{column?.label || ''}</strong>
              )}
              {onColumnTypeChange && (
                <select
                  className="virtual-column-type-select"
                  value={column?.type || 'text'}
                  disabled={readOnly}
                  aria-label={`Column ${columnName(index)} type`}
                  onMouseDown={(event) => event.stopPropagation()}
                  onChange={(event) => onColumnTypeChange(index, event.target.value as GridColumn['type'])}
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                  <option value="boolean">Yes / No</option>
                </select>
              )}
              {onColumnRequiredChange && (
                <label className="virtual-column-required">
                  <input
                    type="checkbox"
                    checked={Boolean(column?.required)}
                    disabled={readOnly}
                    onChange={(event) => onColumnRequiredChange(index, event.target.checked)}
                  />
                  Required
                </label>
              )}
              <button
                type="button"
                className="virtual-column-resizer"
                title="Resize column"
                onPointerDown={(event) => {
                  const startX = event.clientX
                  const startWidth = width
                  const selectedColumns = normalizedRange &&
                    normalizedRange.start.row === 0 &&
                    normalizedRange.end.row === rowCount - 1 &&
                    index >= normalizedRange.start.column &&
                    index <= normalizedRange.end.column
                    ? resizing.selectedColumnIndexes(normalizedRange)
                    : [index]
                  const move = (moveEvent: PointerEvent) => {
                    setUniformColumnWidths(
                      selectedColumns,
                      startWidth + moveEvent.clientX - startX,
                      false,
                    )
                  }
                  const stop = () => {
                    window.removeEventListener('pointermove', move)
                    window.removeEventListener('pointerup', stop)
                    window.removeEventListener('pointercancel', stop)
                    commitDimensions()
                  }
                  window.addEventListener('pointermove', move)
                  window.addEventListener('pointerup', stop)
                  window.addEventListener('pointercancel', stop)
                }}
              />
            </div>
          )
        })}
      </div>

      <div
        className="virtual-row-headers"
        style={{ height: rowVirtualizer.getTotalSize() }}
      >
        {rowVirtualItems.map((virtualRow) => {
          const rowIndex = rowIndexForVirtualIndex(virtualRow.index)
          return <button
            type="button"
            key={virtualRow.key}
            className="virtual-row-header"
            style={{
              height: virtualRow.size,
              transform: `translateY(${virtualRow.start}px)`,
            }}
            onMouseDown={(event) => {
              const startRow = event.shiftKey && normalizedRange &&
                normalizedRange.start.column === 0 &&
                normalizedRange.end.column >= columns.length - 1
                ? range?.start.row ?? rowIndex
                : rowIndex
              setMultiRanges([])
              setActive({ row: rowIndex, column: 0 })
              setRange({
                start: { row: startRow, column: 0 },
                end: { row: rowIndex, column: Math.max(columns.length - 1, 999) },
              })
            }}
            onDoubleClick={() => {
              const selectedRows = normalizedRange &&
                normalizedRange.start.column === 0 &&
                normalizedRange.end.column >= columns.length - 1 &&
                rowIndex >= normalizedRange.start.row &&
                rowIndex <= normalizedRange.end.row
                ? resizing.selectedRowIndexes(normalizedRange).filter((row) => !hiddenRowsSet.has(row))
                : [rowIndex]
              fitRows(selectedRows, (rowIndex) => {
                let longest = 1
                for (let column = 0; column < columns.length; column += 1) {
                  const lines = String(getCell(rowIndex, column) ?? '').split('\n')
                  longest = Math.max(longest, ...lines.map((line) => Math.ceil(line.length / 18)))
                }
                return longest
              })
            }}
          >
            {rowIndex + 1}
            <span
              className="virtual-row-resizer"
              onPointerDown={(event) => {
                const startY = event.clientY
                const startHeight = getRowHeight(rowIndex)
                const selectedRows = normalizedRange &&
                  normalizedRange.start.column === 0 &&
                  normalizedRange.end.column >= columns.length - 1 &&
                  rowIndex >= normalizedRange.start.row &&
                  rowIndex <= normalizedRange.end.row
                  ? resizing.selectedRowIndexes(normalizedRange).filter((row) => !hiddenRowsSet.has(row))
                  : [rowIndex]
                const move = (moveEvent: PointerEvent) => {
                  setUniformRowHeights(
                    selectedRows,
                    startHeight + moveEvent.clientY - startY,
                    false,
                  )
                }
                const stop = () => {
                  window.removeEventListener('pointermove', move)
                  window.removeEventListener('pointerup', stop)
                  window.removeEventListener('pointercancel', stop)
                  commitDimensions()
                }
                window.addEventListener('pointermove', move)
                window.addEventListener('pointerup', stop)
                window.addEventListener('pointercancel', stop)
              }}
            />
          </button>
        })}
      </div>

      <div
        className="virtual-grid-canvas"
        style={{
          width: columnVirtualizer.getTotalSize(),
          height: rowVirtualizer.getTotalSize(),
        }}
      >
        {rowVirtualItems.map((virtualRow) => {
          const rowIndex = rowIndexForVirtualIndex(virtualRow.index)
          return <div
            key={virtualRow.key}
            className="virtual-grid-row"
            style={{
              height: virtualRow.size,
              transform: `translateY(${virtualRow.start}px)`,
              width: columnVirtualizer.getTotalSize(),
            }}
          >
            {columnVirtualItems.map((virtualColumn) => {
              const row = rowIndex
              const column = virtualColumn.index
              const value = getCell(row, column)
              const selectedCell = active.row === row && active.column === column
              const address = { row, column }
              const inRange = addressInRange(address, range) ||
                multiRanges.some((item) => addressInRange(address, item))
              const style = getStyle?.(row, column)
              const comment = getComment?.(row, column)
              const isEditing = editing?.row === row && editing.column === column
              return (
                <div
                  key={virtualColumn.key}
                  ref={selectedCell ? activeCellRef : undefined}
                  className={`virtual-grid-cell${selectedCell ? ' is-active' : ''}${inRange ? ' is-range' : ''}`}
                  style={{
                    width: virtualColumn.size,
                    height: virtualRow.size,
                    transform: `translateX(${virtualColumn.start}px)`,
                    ...style,
                  }}
                  title={comment || undefined}
                  onMouseDown={(event) => {
                    if (event.ctrlKey || event.metaKey) {
                      setMultiRanges((current) => [...current, { start: address, end: address }])
                    } else if (event.shiftKey && range) {
                      setRange({ start: range.start, end: address })
                    } else {
                      setMultiRanges([])
                      setRange({ start: address, end: address })
                      setActive(address)
                    }
                    setDragSelecting(true)
                  }}
                  onMouseEnter={() => {
                    if (dragSelecting) setRange((current) => current ? { start: current.start, end: address } : { start: address, end: address })
                  }}
                  onMouseUp={() => setDragSelecting(false)}
                  onDoubleClick={() => startEditing(address)}
                  onKeyDown={(event) => handleKeyDown(event, address)}
                  tabIndex={selectedCell ? 0 : -1}
                >
                  {isEditing ? (
                    <input
                      autoFocus
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onBlur={() => void commitEditing()}
                      onKeyDown={(event) => {
                        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                          event.preventDefault()
                          event.stopPropagation()
                          void fillSelection(address)
                        } else if (event.key === 'Enter') {
                          event.preventDefault()
                          event.stopPropagation()
                          void commitEditing()
                        }
                        if (event.key === 'Escape') cancelEditing()
                      }}
                    />
                  ) : (
                    <span>{value === null ? '' : String(value)}</span>
                  )}
                  {selectedCell && (
                    <button
                      type="button"
                      className="virtual-fill-handle"
                      title="Fill handle"
                      onMouseDown={(event) => {
                        event.stopPropagation()
                        beginFill()
                      }}
                      onMouseUp={(event) => {
                        event.stopPropagation()
                        void finishFill(address)
                      }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        })}
      </div>

      {contextMenu && (
        <div
          className="virtual-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role="menu"
        >
          <button type="button" onClick={() => onRowInsert?.(active.row)}>Insert row</button>
          <button type="button" onClick={() => onRowDelete?.(active.row)}>Delete row</button>
          <button type="button" onClick={() => onColumnInsert?.(active.column)}>Insert column</button>
          <button type="button" onClick={() => onColumnDelete?.(active.column)}>Delete column</button>
          <hr />
          <button type="button" onClick={() => void onCellChange(active.row, active.column, '')}>Clear contents</button>
          <button type="button" onClick={() => contextAction('sort-asc')}>Sort A to Z</button>
          <button type="button" onClick={() => contextAction('sort-desc')}>Sort Z to A</button>
          <button type="button" onClick={() => setContextFilter((current) => current ? '' : 'filter')}>Filter</button>
          <hr />
          <button type="button" onClick={() => onComment?.(active)}>Add comment</button>
          <button type="button" onClick={() => onValidation?.(active)}>Data validation</button>
          <button type="button" onClick={() => setPasteModal({ open: true, text: '' })}>Paste special</button>
          <button type="button" onClick={() => setContextMenu(null)}>Close</button>
        </div>
      )}

      {pasteModal.open && (
        <div className="virtual-modal-backdrop" role="presentation" onMouseDown={() => setPasteModal({ open: false, text: '' })}>
          <div className="virtual-paste-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <h3>Paste Special</h3>
            {pasteModal.text && <textarea value={pasteModal.text} readOnly />}
            <div>
              {(['all', 'values', 'formulas', 'formats', 'transpose'] as PasteSpecialMode[]).map((mode) => (
                <button key={mode} type="button" onClick={() => void applyPaste(mode)}>
                  {mode === 'all' ? 'All' : mode[0].toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setPasteModal({ open: false, text: '' })}>Cancel</button>
          </div>
        </div>
      )}

      <div
        className="virtual-sheet-status"
        onPaste={handlePaste}
        onCopy={handleCopy}
      >
        <span>{selectedCount ? `${selectedCount} selected` : 'Ready'}</span>
        <span>{rangeAddress(range || { start: active, end: active })}</span>
        <span>{visibleRows.toLocaleString()} virtual rows loaded</span>
      </div>
    </div>
  )
}
