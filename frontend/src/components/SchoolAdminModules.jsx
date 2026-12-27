import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import api from '../services/api.js'
import { confirmAction, promptAction } from '../services/actionFeedback.js'
import { useAuth } from '../context/useAuth.js'
import { DEFAULT_SCHOOL_FIELD_LABELS, SCHOOL_FIELD_LABEL_OPTIONS } from '../school/fieldLabels.js'
import { SpreadsheetCalculationEngine } from '../spreadsheet/calculationEngine'
import { useWorkbookStore } from '../spreadsheet/workbookStore'
import { useSpreadsheetCollaboration } from '../spreadsheet/useSpreadsheetCollaboration'
import { VirtualSpreadsheetGrid } from './grid/VirtualSpreadsheetGrid'
import { RibbonToolbar, FormulaBar, SheetTabBar } from './toolbar'
import { CopilotDrawer } from './ai'
import {
  ChartBuilderModal,
  PivotBuilderModal,
  DataToolsModal,
  ConditionalFormattingModal,
  ProtectionModal,
  FileModal,
} from './modals'

const errorMessage = (error, fallback) => error.response?.data?.message || fallback
const roleLabel = (role) => role === 'superadmin' ? 'Super Admin' : role === 'admin' ? 'Sub Admin' : role
const displayValues = (row) => row.values || {}
const fetchEnrollmentData = (page = 1, search = '') => Promise.all([
  api.get('/admin/enrollments', { params: { page, limit: 25, search } }),
  api.get('/admin/users', { params: { page: 1, limit: 100, role: 'student', status: 'active' } }),
  api.get('/admin/courses', { params: { page: 1, limit: 100 } }),
])

function Feedback({ error, notice, onDismiss }) {
  const message = error || notice
  if (!message) return null
  return (
    <div className={`school-admin-feedback${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'}>
      <span>{message}</span>
      <button className="school-text-button" type="button" onClick={onDismiss}>Dismiss</button>
    </div>
  )
}

function SchoolPagination({ page, pages, total, onPageChange }) {
  if (pages <= 1) return null
  return (
    <div className="pagination-controls">
      <button className="btn btn-secondary" type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Previous</button>
      <span>Page {page} of {pages} · {total} total</span>
      <button className="btn btn-secondary" type="button" disabled={page >= pages} onClick={() => onPageChange(page + 1)}>Next</button>
    </div>
  )
}

function typedValue(column, value) {
  if (value === '' || value === null || value === undefined) return column.type === 'text' ? '' : null
  if (column.type === 'number') return Number(value)
  if (column.type === 'boolean') return Boolean(value)
  return value
}

const excelColumnName = (index) => {
  let name = ''
  let value = index + 1
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

const parseExcelAddress = (address) => {
  const match = /^([A-Z]+)(\d+)$/i.exec(address.trim())
  if (!match) return null
  let column = 0
  for (const character of match[1].toUpperCase()) column = column * 26 + character.charCodeAt(0) - 64
  return { row: Number(match[2]) - 1, column: column - 1 }
}

function ExcelSheet({
  table,
  columns,
  rows,
  setRows,
  tableId,
  saving,
  setSaving,
  setError,
  setNotice,
  onAddColumn,
  onAddRow,
  onDeleteColumn,
  onDeleteRow,
  setTables,
  sheetTabs = [],
  onAddSheet,
  onRenameSheet,
  onDuplicateSheet,
  onHideSheet,
  onColorSheet,
  onReorderSheet,
}) {
  const [selected, setSelected] = useState({ row: 0, column: 0 })
  const [drafts, setDrafts] = useState({})
  const [formats, setFormats] = useState({})
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [showFind, setShowFind] = useState(false)
  const [history, setHistory] = useState([])
  const [future, setFuture] = useState([])
  const [rangeStart, setRangeStart] = useState(null)
  const [rangeEnd, setRangeEnd] = useState(null)
  const [freezeRows, setFreezeRows] = useState(0)
  const [freezeColumns, setFreezeColumns] = useState(0)
  const [zoom, setZoom] = useState(100)
  const [showCopilot, setShowCopilot] = useState(false)
  const [editToolsVisible, setEditToolsVisible] = useState(true)
  const [rowFilter, setRowFilter] = useState(null)
  const [showVersions, setShowVersions] = useState(false)
  const [versions, setVersions] = useState([])
  const [activeRibbonTab, setActiveRibbonTab] = useState('Home')
  const [chartOpen, setChartOpen] = useState(false)
  const [pivotOpen, setPivotOpen] = useState(false)
  const [conditionalOpen, setConditionalOpen] = useState(false)
  const [dataModal, setDataModal] = useState(null)
  const [protectionOpen, setProtectionOpen] = useState(false)
  const [fileOpen, setFileOpen] = useState(false)
  const [gridlines, setGridlines] = useState(true)
  const protectedSheet = Boolean(table.isProtected)
  const [namedRanges, setNamedRanges] = useState({})
  const gridRef = useRef(null)
  const { broadcastCursor, updateCell, updateStyle } = useSpreadsheetCollaboration(tableId)
  const workbookSaveStatus = useWorkbookStore((state) => state.saveStatus)
  const workbookLayout = useWorkbookStore((state) => state.layout)
  const activeWorkbookId = useWorkbookStore((state) => state.activeWorkbookId)
  const showWorkbookFormulas = useWorkbookStore((state) => state.showFormulas)
  const undoWorkbook = useWorkbookStore((state) => state.undo)
  const redoWorkbook = useWorkbookStore((state) => state.redo)
  const copilotDataRef = useRef({ rows, columns })
  useEffect(() => {
    copilotDataRef.current = { rows, columns }
  }, [columns, rows])

  const displayValue = useCallback((row, column) =>
    drafts[row._id]?.[column.key] ?? displayValues(row)[column.key] ?? ''
  , [drafts])

  const hiddenRows = useMemo(() => {
    if (!rowFilter || rowFilter.tableId !== tableId || !rowFilter.value.trim()) return []
    const column = columns[rowFilter.column]
    if (!column) return []
    const expected = rowFilter.value.toLocaleLowerCase()
    return rows.flatMap((row, rowIndex) => {
      const rawValue = drafts[row._id]?.[column.key] ?? displayValues(row)[column.key] ?? ''
      const value = String(rawValue)
      const normalizedValue = value.toLocaleLowerCase()
      let matches = true
      if (rowFilter.condition === 'contains') matches = normalizedValue.includes(expected)
      else if (rowFilter.condition === 'equals') matches = normalizedValue === expected
      else if (rowFilter.condition === 'starts') matches = normalizedValue.startsWith(expected)
      else if (rowFilter.condition === 'greater' || rowFilter.condition === 'less') {
        const numericValue = Number(value)
        const numericExpected = Number(rowFilter.value)
        matches = value.trim() !== '' && Number.isFinite(numericValue) && Number.isFinite(numericExpected) &&
          (rowFilter.condition === 'greater' ? numericValue > numericExpected : numericValue < numericExpected)
      }
      return matches ? [] : [rowIndex]
    })
  }, [columns, drafts, rowFilter, rows, tableId])

  const persistLayout = useCallback(async (dimensions) => {
    const store = useWorkbookStore.getState()
    store.setSaveStatus('Saving...')
    try {
      await api.patch(`/school/custom-tables/${tableId}`, {
        columnWidths: dimensions.columnWidths,
        rowHeights: dimensions.rowHeights,
      })
      setTables((current) => current.map((item) => item._id === tableId
        ? { ...item, columnWidths: dimensions.columnWidths, rowHeights: dimensions.rowHeights }
        : item
      ))
      store.setSaveStatus('Saved to Cloud')
    } catch (requestError) {
      store.setSaveStatus('Save failed')
      setError(errorMessage(requestError, 'Unable to save row and column dimensions'))
    }
  }, [setError, setTables, tableId])

  useEffect(() => {
    const store = useWorkbookStore.getState()
    store.setActiveWorkbook(tableId)
    store.setActiveSheet(table._id)
    store.setLayout({
      columnWidths: table.columnWidths ? Object.fromEntries(
        table.columnWidths instanceof Map
          ? Array.from(table.columnWidths.entries())
          : Object.entries(table.columnWidths)
      ) : {},
      rowHeights: table.rowHeights ? Object.fromEntries(
        table.rowHeights instanceof Map
          ? Array.from(table.rowHeights.entries())
          : Object.entries(table.rowHeights)
      ) : {},
    })
  }, [tableId, table._id, table.columnWidths, table.rowHeights])

  useEffect(() => {
    const matrix = [
      columns.map((column) => column.label),
      ...rows.map((row) => columns.map((column) => displayValue(row, column))),
    ]
    SpreadsheetCalculationEngine.reset({ [table.name || 'Sheet1']: matrix })
  }, [table.name, tableId, columns, rows, displayValue])

  useEffect(() => {
    const handleShortcut = (event) => {
      if (event.key === '~' && event.ctrlKey) {
        event.preventDefault()
        useWorkbookStore.getState().setShowFormulas(!useWorkbookStore.getState().showFormulas)
        return
      }
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault()
        const store = useWorkbookStore.getState()
        const command = event.shiftKey
          ? store.redoStack[store.redoStack.length - 1]
          : store.undoStack[store.undoStack.length - 1]
        if (event.shiftKey) redoWorkbook()
        else undoWorkbook()
        const layout = event.shiftKey ? command?.after.layout : command?.before.layout
        if (layout) void persistLayout(useWorkbookStore.getState().layout)
      }
      if (event.key.toLowerCase() === 'y') {
        event.preventDefault()
        const store = useWorkbookStore.getState()
        const command = store.redoStack[store.redoStack.length - 1]
        redoWorkbook()
        if (command?.after.layout) void persistLayout(useWorkbookStore.getState().layout)
      }
      if (event.key.toLowerCase() === 'g') {
        event.preventDefault()
        setShowFind((current) => !current)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [persistLayout, redoWorkbook, undoWorkbook])

  const evaluateFormula = (value) => {
    if (typeof value !== 'string' || !value.startsWith('=')) return value
    const formula = value.slice(1).trim()
    const rangeMatch = /^([A-Z]+\d+):([A-Z]+\d+)$/i.exec(formula)
    if (rangeMatch) {
      const first = parseExcelAddress(rangeMatch[1])
      const last = parseExcelAddress(rangeMatch[2])
      if (first && last) {
        const values = []
        for (let rowIndex = Math.min(first.row, last.row); rowIndex <= Math.max(first.row, last.row); rowIndex += 1) {
          for (let columnIndex = Math.min(first.column, last.column); columnIndex <= Math.max(first.column, last.column); columnIndex += 1) {
            const row = rows[rowIndex]
            const column = columns[columnIndex]
            if (row && column) values.push(Number(displayValue(row, column)))
          }
        }
        return values.filter(Number.isFinite)
      }
    }
    const aggregateMatch = /^(SUM|AVERAGE|COUNT|MIN|MAX)\(([A-Z]+\d+):([A-Z]+\d+)\)$/i.exec(formula)
    if (aggregateMatch) {
      const first = parseExcelAddress(aggregateMatch[2])
      const last = parseExcelAddress(aggregateMatch[3])
      if (!first || !last) return '#REF!'
      const values = []
      for (let rowIndex = Math.min(first.row, last.row); rowIndex <= Math.max(first.row, last.row); rowIndex += 1) {
        for (let columnIndex = Math.min(first.column, last.column); columnIndex <= Math.max(first.column, last.column); columnIndex += 1) {
          const row = rows[rowIndex]
          const column = columns[columnIndex]
          if (row && column) {
            const number = Number(displayValue(row, column))
            if (Number.isFinite(number)) values.push(number)
          }
        }
      }
      if (aggregateMatch[1].toUpperCase() === 'SUM') return values.reduce((total, value) => total + value, 0)
      if (aggregateMatch[1].toUpperCase() === 'AVERAGE') return values.length ? values.reduce((total, item) => total + item, 0) / values.length : 0
      if (aggregateMatch[1].toUpperCase() === 'COUNT') return values.length
      if (aggregateMatch[1].toUpperCase() === 'MIN') return values.length ? Math.min(...values) : 0
      if (aggregateMatch[1].toUpperCase() === 'MAX') return values.length ? Math.max(...values) : 0
    }
    const reference = parseExcelAddress(formula)
    if (reference) {
      const row = rows[reference.row]
      const column = columns[reference.column]
      return row && column ? displayValue(row, column) : '#REF!'
    }
    return '#NAME?'
  }

  const cellAddress = `${excelColumnName(selected.column)}${selected.row + 1}`
  const selectedRow = rows[selected.row]
  const selectedColumn = columns[selected.column]
  const formulaValue = selectedRow && selectedColumn
    ? displayValue(selectedRow, selectedColumn)
    : ''

  const pushHistory = () => {
    setHistory((current) => [...current.slice(-49), rows.map((row) => ({ ...row, values: { ...displayValues(row) } }))])
    setFuture([])
  }

  const undo = () => {
    if (!history.length) return
    const previous = history[history.length - 1]
    setFuture((current) => [rows.map((row) => ({ ...row, values: { ...displayValues(row) } })), ...current])
    setHistory((current) => current.slice(0, -1))
    setRows(previous)
  }

  const redo = () => {
    if (!future.length) return
    const next = future[0]
    setHistory((current) => [...current, rows.map((row) => ({ ...row, values: { ...displayValues(row) } }))])
    setFuture((current) => current.slice(1))
    setRows(next)
  }

  const saveCell = async (row, column, value, silent = false) => {
    const normalized = typeof value === 'string' && value.startsWith('=')
      ? value
      : typedValue(column, value)
    const beforeCell = {
      v: displayValues(row)[column.key] ?? null,
      f: typeof displayValues(row)[column.key] === 'string' && String(displayValues(row)[column.key]).startsWith('=') ? String(displayValues(row)[column.key]) : '',
      s: row.metadata?.[`${row._id}:${column.key}`]?.style || {},
    }
    const afterCell = {
      v: normalized,
      f: typeof normalized === 'string' && normalized.startsWith('=') ? normalized : '',
      s: beforeCell.s,
    }
    const { rows: currentRows, columns: currentColumns } = copilotDataRef.current
    useWorkbookStore.getState().executeCommand({
      label: `Edit ${cellAddress}`,
      before: { cells: { [`row:${currentRows.indexOf(row)}:${currentColumns.indexOf(column)}`]: beforeCell }, styles: {} },
      after: { cells: { [`row:${currentRows.indexOf(row)}:${currentColumns.indexOf(column)}`]: afterCell }, styles: {} },
    })
    useWorkbookStore.getState().setCell(table._id, currentRows.indexOf(row), currentColumns.indexOf(column), afterCell)
    updateCell(table._id, currentRows.indexOf(row), currentColumns.indexOf(column), afterCell)
    setSaving(true)
    setError('')
    try {
      const values = { ...displayValues(row), [column.key]: normalized }
      const { data } = await api.patch(`/school/custom-tables/${tableId}/rows/${row._id}`, { values })
      copilotDataRef.current = {
        ...copilotDataRef.current,
        rows: copilotDataRef.current.rows.map((item) => item._id === row._id ? data.row : item),
      }
      setRows((current) => current.map((item) => item._id === row._id ? data.row : item))
      setDrafts((current) => {
        const next = { ...current }
        delete next[row._id]?.[column.key]
        return next
      })
      useWorkbookStore.getState().setSaveStatus('Saved to Cloud')
      if (!silent) setNotice(`${cellAddress} saved.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save cell'))
    } finally {
      setSaving(false)
    }

  }

  const ensureCopilotRange = async (rowCount, columnCount, values, start) => {
    const rangeRows = values.length
    const rangeColumns = Math.max(0, ...values.map((row) => row.length))
    if (rangeRows > 100 || rangeColumns > 50 || rangeRows * rangeColumns > 5000) {
      throw new Error('AI table output is limited to 100 rows, 50 columns, and 5,000 cells.')
    }
    let nextColumns = [...copilotDataRef.current.columns]
    if (columnCount > nextColumns.length && columnCount > 50) {
      throw new Error('AI table output is limited to 100 rows, 50 columns, and 5,000 cells.')
    }
    while (nextColumns.length < columnCount) {
      const label = `Column ${nextColumns.length + 1}`
      const { data } = await api.post(`/school/custom-tables/${tableId}/columns`, {
        label,
        type: 'text',
        required: false,
      })
      nextColumns = [...nextColumns, data.column]
      setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
    }
    let nextRows = [...copilotDataRef.current.rows]
    if (rowCount > nextRows.length && rowCount > 100) {
      throw new Error('AI table output is limited to 100 rows, 50 columns, and 5,000 cells.')
    }
    while (nextRows.length < rowCount) {
      const rowIndex = nextRows.length
      const rowValues = Object.fromEntries(nextColumns.map((column, columnIndex) => {
        const value = values[rowIndex - start.row]?.[columnIndex - start.column]
        return [column.key, value === undefined ? typedValue(column, '') : typedValue(column, value)]
      }))
      const { data } = await api.post(`/school/custom-tables/${tableId}/rows`, { values: rowValues })
      nextRows = [...nextRows, data.row]
    }
    copilotDataRef.current = { rows: nextRows, columns: nextColumns }
    setRows(nextRows)
    return {
      rows: nextRows.map((row) => ({
        _id: row._id,
        values: displayValues(row),
        metadata: row.metadata || {},
      })),
      columns: nextColumns.map((column) => ({
        _id: column._id,
        key: column.key,
        label: column.label,
        type: column.type,
        required: Boolean(column.required),
      })),
    }
  }

  const setCellDraft = (row, column, value) => {
    setDrafts((current) => ({
      ...current,
      [row._id]: { ...(current[row._id] || {}), [column.key]: value },
    }))
  }

  const applyFormat = (format, value) => {
    if (!selectedRow || !selectedColumn) return
    const key = `${selectedRow._id}:${selectedColumn.key}`
    setFormats((current) => ({ ...current, [key]: { ...(current[key] || {}), [format]: value } }))
    useWorkbookStore.getState().setCellStyle(
      table._id,
      selected.row,
      selected.column,
      { [format]: value }
    )
    updateStyle(table._id, selected.row, selected.column, { [format]: value })
  }

  const setSelectedComment = async () => {
    if (!selectedRow || !selectedColumn) return
    const comment = await promptAction(`Comment for ${cellAddress}`, '')
    if (comment === null) return
    setSaving(true)
    try {
      const values = { ...displayValues(selectedRow), [selectedColumn.key]: displayValue(selectedRow, selectedColumn) }
      const metadata = {
        ...(selectedRow.metadata || {}),
        [`${selectedRow._id}:${selectedColumn.key}`]: {
          comment: comment.trim(),
        },
      }
      await api.patch(`/school/custom-tables/${tableId}/rows/${selectedRow._id}`, {
        values,
        metadata,
      })
      setNotice(comment.trim() ? `Comment added to ${cellAddress}.` : `Comment removed from ${cellAddress}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update the comment'))
    } finally {
      setSaving(false)
    }
  }

  const mergeSelectedRange = () => {
    if (!rangeStart || !rangeEnd) return
    const first = rangeStart
    const last = rangeEnd
    for (let rowIndex = Math.min(first.row, last.row); rowIndex <= Math.max(first.row, last.row); rowIndex += 1) {
      for (let columnIndex = Math.min(first.column, last.column); columnIndex <= Math.max(first.column, last.column); columnIndex += 1) {
        const row = rows[rowIndex]
        const column = columns[columnIndex]
        if (!row || !column) continue
        const key = `${row._id}:${column.key}`
        setFormats((current) => ({
          ...current,
          [key]: { ...(current[key] || {}), merged: true },
        }))
      }
    }
    setNotice('Selected range marked for merge in the current view.')
  }

  const setSelectedValidation = async () => {
    if (!selectedRow || !selectedColumn) return
    const mode = await promptAction(`Data validation for ${cellAddress}`, 'none')
    if (mode === null) return
    const normalizedMode = ['list', 'number', 'date', 'none'].includes(mode)
      ? mode
      : 'none'
    setSaving(true)
    try {
      const metadata = {
        ...(selectedRow.metadata || {}),
        [`${selectedRow._id}:${selectedColumn.key}`]: {
          ...(selectedRow.metadata?.[`${selectedRow._id}:${selectedColumn.key}`] || {}),
          validation: normalizedMode,
        },
      }
      await api.patch(`/school/custom-tables/${tableId}/rows/${selectedRow._id}`, {
        values: displayValues(selectedRow),
        metadata,
      })
      setNotice(normalizedMode === 'none' ? 'Data validation cleared.' : `Data validation set to ${normalizedMode}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update data validation'))
    } finally {
      setSaving(false)
    }
  }

  const sortColumn = async (descending = false) => {
    if (!selectedColumn) return
    pushHistory()
    const sorted = [...rows].sort((first, second) => {
      const a = displayValue(first, selectedColumn)
      const b = displayValue(second, selectedColumn)
      if (typeof a === 'number' && typeof b === 'number') return descending ? b - a : a - b
      return descending
        ? String(b).localeCompare(String(a), undefined, { numeric: true })
        : String(a).localeCompare(String(b), undefined, { numeric: true })
    })
    setRows(sorted)
    setNotice(`Sorted ${selectedColumn.label} ${descending ? 'descending' : 'ascending'}.`)
  }

  const findNext = () => {
    if (!findText) return
    for (let rowIndex = selected.row; rowIndex < rows.length; rowIndex += 1) {
      const startColumn = rowIndex === selected.row ? selected.column + 1 : 0
      for (let columnIndex = startColumn; columnIndex < columns.length; columnIndex += 1) {
        if (String(displayValue(rows[rowIndex], columns[columnIndex])).toLowerCase().includes(findText.toLowerCase())) {
          setSelected({ row: rowIndex, column: columnIndex })
          gridRef.current?.querySelector(`[data-cell="${rowIndex}:${columnIndex}"]`)?.focus()
          return
        }
      }
    }
  }

  const replaceSelected = async () => {
    if (!selectedRow || !selectedColumn) return
    const value = String(displayValue(selectedRow, selectedColumn)).replace(findText, replaceText)
    setCellDraft(selectedRow, selectedColumn, value)
    await saveCell(selectedRow, selectedColumn, value)
  }

  const replaceAll = async () => {
    if (!findText) return
    setSaving(true)
    try {
      for (const row of rows) {
        const values = { ...displayValues(row) }
        let changed = false
        for (const column of columns) {
          const value = String(values[column.key] ?? '')
          if (value.includes(findText)) {
            values[column.key] = typedValue(column, value.split(findText).join(replaceText))
            changed = true
          }
        }
        if (changed) await api.patch(`/school/custom-tables/${tableId}/rows/${row._id}`, { values })
      }
      const { data } = await api.get(`/school/custom-tables/${tableId}/rows`)
      setRows(data.rows)
      setNotice(`Replaced matches for “${findText}”.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to replace spreadsheet values'))
    } finally {
      setSaving(false)
    }
  }


  const exportCsv = () => {
    const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const lines = [
      columns.map((column) => escape(column.label)).join(','),
      ...rows.map((row) => columns.map((column) => escape(displayValue(row, column))).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${table.name}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const exportXlsx = () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      columns.map((column) => column.label),
      ...rows.map((row) => columns.map((column) => evaluateFormula(displayValue(row, column)))),
    ])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, table.name.slice(0, 31) || 'Sheet1')
    XLSX.writeFile(workbook, `${table.name}.xlsx`)
  }

  const printSheet = () => window.print()

  const formulaDraft = typeof formulaValue === 'string' || typeof formulaValue === 'number'
    ? String(formulaValue)
    : ''

  return (
    <div className={`excel-workbook${gridlines ? '' : ' excel-no-gridlines'}${protectedSheet ? ' excel-sheet-protected' : ''}`}>
      <div className="excel-edit-tools-control">
        <button
          className="btn btn-secondary"
          type="button"
          aria-expanded={editToolsVisible}
          onClick={() => setEditToolsVisible((visible) => !visible)}
        >
          {editToolsVisible ? 'Hide edit tools' : 'Show edit tools'}
        </button>
        {!editToolsVisible && <span className="muted">Double-click a cell to edit it directly.</span>}
      </div>
      {editToolsVisible && (
        <>
      <RibbonToolbar
        activeTab={activeRibbonTab}
        onActiveTabChange={(tab) => setActiveRibbonTab(tab)}
        onFormat={(format, value) => {
          if (format === 'merge') mergeSelectedRange()
          else applyFormat(format, value)
        }}
        onUndo={undo}
        onRedo={redo}
        canUndo={history.length > 0}
        canRedo={future.length > 0}
        onFreeze={() => {
          setFreezeRows((value) => value ? 0 : 1)
          setFreezeColumns((value) => value ? 0 : 1)
        }}
        onShowFormulas={() => useWorkbookStore.getState().setShowFormulas(!useWorkbookStore.getState().showFormulas)}
        onGridlines={() => setGridlines((value) => !value)}
        zoom={zoom}
        onZoom={setZoom}
        onChart={() => setChartOpen(true)}
        onPivot={() => setPivotOpen(true)}
        onConditional={() => setConditionalOpen(true)}
        onSortModal={() => setDataModal('sort')}
        onFilterModal={() => setDataModal('filter')}
        onValidation={() => setDataModal('validation')}
        onTextColumns={() => setDataModal('text-columns')}
        onDuplicates={() => setDataModal('duplicates')}
        onFindReplace={() => setShowFind(true)}
        onGoalSeek={() => setDataModal('goal-seek')}
        onProtection={() => setProtectionOpen(true)}
        onVersionHistory={() => setShowVersions(true)}
        onFileImport={() => setFileOpen(true)}
        onFileExport={() => setFileOpen(true)}
      />

      {showFind && (
        <div className="excel-find">
          <input className="input" value={findText} onChange={(event) => setFindText(event.target.value)} placeholder="Find" />
          <input className="input" value={replaceText} onChange={(event) => setReplaceText(event.target.value)} placeholder="Replace" />
          <button className="btn btn-secondary" type="button" onClick={findNext}>Find next</button>
          <button className="btn btn-secondary" type="button" onClick={replaceSelected}>Replace</button>
          <button className="btn btn-secondary" type="button" onClick={replaceAll}>Replace all</button>
        </div>
      )}


      <FormulaBar
        address={cellAddress}
        value={formulaDraft}
        disabled={!selectedRow || !selectedColumn || saving}
        namedRanges={namedRanges}
        onAddressChange={(address) => {
          const parsed = parseExcelAddress(address)
          if (parsed) setSelected(parsed)
        }}
        onNamedRange={(name, range) => {
          setNamedRanges((current) => ({ ...current, [name]: range }))
          setNotice(`Named range ${name} created for ${range}.`)
        }}
        onValueChange={(value) => {
          if (selectedRow && selectedColumn) setCellDraft(selectedRow, selectedColumn, value)
        }}
        onCommit={() => {
          if (selectedRow && selectedColumn) {
            const draft = drafts[selectedRow._id]?.[selectedColumn.key]
            if (draft !== undefined) void saveCell(selectedRow, selectedColumn, draft)
          }
        }}
      />
        </>
      )}

      <VirtualSpreadsheetGrid
        columns={columns.map((column) => ({
          id: column.key,
          label: column.label,
          type: column.type,
          width: 150,
          required: column.required,
        }))}
        getCell={(rowIndex, columnIndex) => {
          const row = rows[rowIndex]
          const column = columns[columnIndex]
          if (!row || !column) return ''
          const value = displayValue(row, column)
          return showWorkbookFormulas ? value : evaluateFormula(value)
        }}
        getStyle={(rowIndex, columnIndex) => {
          const row = rows[rowIndex]
          const column = columns[columnIndex]
          if (!row || !column) return undefined
          const format = formats[`${row._id}:${column.key}`] || {}
          return {
            fontWeight: format.bold ? 700 : undefined,
            fontStyle: format.italic ? 'italic' : undefined,
            textDecoration: format.underline ? 'underline' : undefined,
            textAlign: format.align || 'left',
            whiteSpace: format.wrap ? 'normal' : 'nowrap',
            backgroundColor: format.backgroundColor || (format.highlight ? '#fff2cc' : undefined),
            color: format.color || undefined,
            fontFamily: format.fontFamily || undefined,
            fontSize: format.fontSize ? `${format.fontSize}px` : undefined,
            border: format.border ? '1px solid #334155' : undefined,
          }
        }}
        getComment={(rowIndex, columnIndex) =>
          rows[rowIndex]?.metadata?.[`${rows[rowIndex]._id}:${columns[columnIndex]?.key}`]?.comment
        }
        onCellChange={async (rowIndex, columnIndex, value) => {
          const row = rows[rowIndex]
          const column = columns[columnIndex]
          if (!row || !column) return
          await saveCell(row, column, value, true)
          broadcastCursor(table._id, rowIndex, columnIndex)
        }}
        onRowInsert={() => onAddRow()}
        onColumnInsert={() => onAddColumn()}
        onRowDelete={(rowIndex) => {
          const row = rows[rowIndex]
          if (row) void onDeleteRow(row)
        }}
        onColumnDelete={(columnIndex) => {
          const column = columns[columnIndex]
          if (column) void onDeleteColumn(column.key)
        }}
        onSort={async (columnIndex, direction) => {
          const column = columns[columnIndex]
          if (column) await sortColumn(direction === 'desc')
        }}
        onComment={(address) => {
          setSelected(address)
          void setSelectedComment()
        }}
        onValidation={(address) => {
          setSelected(address)
          void setSelectedValidation()
        }}
        onRangeChange={(nextRange) => {
          setRangeStart(nextRange.start)
          setRangeEnd(nextRange.end)
        }}
        hiddenRows={hiddenRows}
        freezeRows={freezeRows}
        freezeColumns={freezeColumns}
        zoom={zoom}
        rowCount={100000}
        readOnly={protectedSheet}
        initialColumnWidths={activeWorkbookId === tableId
          ? workbookLayout.columnWidths
          : table.columnWidths ? Object.fromEntries(
            table.columnWidths instanceof Map
              ? Array.from(table.columnWidths.entries())
              : Object.entries(table.columnWidths)
          ) : {}}
        initialRowHeights={activeWorkbookId === tableId
          ? workbookLayout.rowHeights
          : table.rowHeights ? Object.fromEntries(
            table.rowHeights instanceof Map
              ? Array.from(table.rowHeights.entries())
              : Object.entries(table.rowHeights)
          ) : {}}
        onDimensionsChange={async (dimensions) => {
          const store = useWorkbookStore.getState()
          const beforeLayout = store.layout
          store.executeCommand({
            label: 'Resize rows or columns',
            before: { cells: {}, styles: {}, layout: beforeLayout },
            after: { cells: {}, styles: {}, layout: dimensions },
          })
          store.setLayout(dimensions)
          await persistLayout(dimensions)
        }}
        onColumnRename={async (columnIndex, label) => {
          const column = columns[columnIndex]
          if (!column) return
          const { data } = await api.patch(`/school/custom-tables/${tableId}/columns/${column._id}`, {
            label,
            type: column.type,
            required: Boolean(column.required),
          })
          setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
        }}
        onColumnTypeChange={async (columnIndex, type) => {
          const column = columns[columnIndex]
          if (!column) return
          const { data } = await api.patch(`/school/custom-tables/${tableId}/columns/${column._id}`, {
            label: column.label,
            type,
            required: Boolean(column.required),
          })
          setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
        }}
        onColumnRequiredChange={async (columnIndex, required) => {
          const column = columns[columnIndex]
          if (!column) return
          const { data } = await api.patch(`/school/custom-tables/${tableId}/columns/${column._id}`, {
            label: column.label,
            type: column.type,
            required,
          })
          setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
        }}
      />
      <button
        type="button"
        className="excel-copilot-toggle"
        title="Open or collapse Kimbi"
        onClick={() => setShowCopilot((open) => !open)}
      >
        Kimbi
      </button>
      <CopilotDrawer
        open={showCopilot}
        onClose={() => setShowCopilot(false)}
        workbookId={tableId}
        sheetName={table.name}
        selectedRange={rangeStart && rangeEnd
          ? `${excelColumnName(rangeStart.column)}${rangeStart.row + 1}:${excelColumnName(rangeEnd.column)}${rangeEnd.row + 1}`
          : `${excelColumnName(selected.column)}${selected.row + 1}`}
        headers={columns.map((column) => column.label)}
        rows={rows.slice(0, 20).map((row) => columns.map((column) => displayValues(row)[column.key] ?? ''))}
        executionContext={{
          rows: rows.map((row) => ({
            _id: row._id,
            values: displayValues(row),
            metadata: row.metadata || {},
          })),
          columns: columns.map((column) => ({
            _id: column._id,
            key: column.key,
            label: column.label,
            type: column.type,
            required: Boolean(column.required),
          })),
          selectedRange: {
            start: rangeStart || { row: selected.row, column: selected.column },
            end: rangeEnd || { row: selected.row, column: selected.column },
          },
          ensureRange: ensureCopilotRange,
          setRows,
          updateCell: async (rowId, columnKey, value) => {
            const row = copilotDataRef.current.rows.find((item) => item._id === rowId)
            const column = copilotDataRef.current.columns.find((item) => item.key === columnKey)
            if (!row || !column) return
            await saveCell(row, column, value, true)
          },
          addConditionalRule: (range, rule) => {
            for (let rowIndex = range.start.row; rowIndex <= range.end.row; rowIndex += 1) {
              for (let columnIndex = range.start.column; columnIndex <= range.end.column; columnIndex += 1) {
                const row = rows[rowIndex]
                const column = columns[columnIndex]
                if (!row || !column) continue
                setFormats((current) => ({
                  ...current,
                  [`${row._id}:${column.key}`]: {
                    ...(current[`${row._id}:${column.key}`] || {}),
                    conditional: rule.type,
                    highlight: true,
                    ...(rule.style || {}),
                  },
                }))
              }
            }
          },
          addRow: onAddRow,
          addColumn: onAddColumn,
          deleteRow: async (rowId) => {
            await api.delete(`/school/custom-tables/${tableId}/rows/${rowId}`)
          },
          openChart: (chartType, range, title) => {
            setChartOpen(true)
            setNotice(`Prepared ${chartType} chart for ${range}${title ? `: ${title}` : ''}.`)
          },
          openPivot: (config, range) => {
            setPivotOpen(true)
            setNotice(`Prepared pivot configuration for ${range}.`)
          },
        }}
      />

      <ChartBuilderModal
        open={chartOpen}
        onClose={() => setChartOpen(false)}
        data={rows.slice(0, 100).map((row) => Object.fromEntries(columns.map((column) => [column.label, displayValues(row)[column.key] ?? ''])))}
      />
      <PivotBuilderModal
        open={pivotOpen}
        onClose={() => setPivotOpen(false)}
        columns={columns.map((column) => column.label)}
      />
      {dataModal && (
        <DataToolsModal
          open
          mode={dataModal}
          onClose={() => setDataModal(null)}
          onApply={(payload) => {
            if (dataModal === 'duplicates') {
              const seen = new Set()
              setRows((current) => current.filter((row) => {
                const signature = JSON.stringify(displayValues(row))
                if (seen.has(signature)) return false
                seen.add(signature)
                return true
              }))
            }
            if (dataModal === 'text-columns') {
              const delimiter = payload.condition === 'comma' ? ',' : payload.condition === 'semicolon' ? ';' : payload.condition === 'space' ? ' ' : '\t'
              setRows((current) => current.map((row) => {
                const next = { ...displayValues(row) }
                for (const column of columns) {
                  const value = String(next[column.key] ?? '')
                  const parts = value.split(delimiter)
                  if (parts.length > 1) next[column.key] = parts[0]
                }
                return { ...row, values: next }
              }))
            }
            if (dataModal === 'filter') {
              const filterValue = String(payload.primary ?? '').trim()
              setRowFilter(filterValue ? {
                tableId,
                column: rangeStart?.column ?? selected.column,
                condition: String(payload.condition),
                value: filterValue,
              } : null)
              setNotice(filterValue
                ? `Filter applied to ${columns[rangeStart?.column ?? selected.column]?.label || 'the selected column'}.`
                : 'Filter cleared.')
            }
            if (dataModal === 'sort') void sortColumn(payload.direction === 'desc')
            setDataModal(null)
          }}
        />
      )}
      <ConditionalFormattingModal
        open={conditionalOpen}
        onClose={() => setConditionalOpen(false)}
        onApply={(rule) => {
          applyFormat('conditional', rule.type)
          setNotice(`${String(rule.type)} conditional formatting applied.`)
          setConditionalOpen(false)
        }}
      />
      <ProtectionModal
        open={protectionOpen}
        onClose={() => setProtectionOpen(false)}
        onApply={async ({ protected: nextProtected }) => {
          await api.patch(`/school/custom-tables/${tableId}`, { isProtected: nextProtected })
          setTables((current) => current.map((item) => item._id === tableId
            ? { ...item, isProtected: nextProtected }
            : item
          ))
          setProtectionOpen(false)
          setNotice(nextProtected ? 'Sheet protected.' : 'Sheet protection removed.')
        }}
      />
      <FileModal
        open={fileOpen}
        onClose={() => setFileOpen(false)}
        sheetName={table.name}
        onImport={({ sheets, filename }) => {
          const first = sheets.SheetNames[0]
          if (!first) return
          const rowsMatrix = XLSX.utils.sheet_to_json(sheets.Sheets[first], { header: 1 })
          if (!rowsMatrix.length) return
          const header = (rowsMatrix[0] || []).map((value, index) => String(value ?? `Column ${index + 1}`))
          const sampleRows = rowsMatrix.slice(1).map((values) =>
            Object.fromEntries(header.map((label, index) => [columns[index]?.key || `import_${index + 1}`, (values || [])[index] ?? '']))
          )
          setRows((current) => [
            ...current,
            ...sampleRows.map((values) => ({ _id: `import-${filename}-${Math.random().toString(36).slice(2)}`, values })),
          ])
          setNotice(`Imported ${filename} with ${sampleRows.length} row(s).`)
          setFileOpen(false)
        }}
        onExport={(format) => {
          if (format === 'csv') exportCsv()
          if (format === 'xlsx') exportXlsx()
          if (format === 'json') {
            const blob = new Blob([JSON.stringify(rows.map((row) => displayValues(row)), null, 2)], { type: 'application/json' })
            const link = document.createElement('a')
            link.href = URL.createObjectURL(blob)
            link.download = `${table.name}.json`
            link.click()
            URL.revokeObjectURL(link.href)
          }
          setFileOpen(false)
        }}
      />
      {showVersions && (
        <div className="excel-modal-backdrop" role="presentation" onMouseDown={() => setShowVersions(false)}>
          <div className="excel-modal excel-version-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <div className="excel-modal-heading"><div><h3>Version History</h3><p>Restore a saved workbook snapshot.</p></div><button type="button" onClick={() => setShowVersions(false)}>×</button></div>
            <button
              className="btn btn-primary"
              type="button"
              onClick={async () => {
                await api.post(`/school/custom-tables/${tableId}/versions`, { label: `Snapshot ${new Date().toLocaleString()}` })
                setNotice('Version snapshot saved.')
              }}
            >
              Save current snapshot
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={async () => {
                const { data } = await api.get(`/school/custom-tables/${tableId}/versions`)
                setVersions(data.snapshots || [])
              }}
            >
              Load version history
            </button>
            {versions.map((snapshot) => (
              <button
                className="excel-version-row"
                type="button"
                key={snapshot._id}
                onClick={async () => {
                  await api.post(`/school/custom-tables/${tableId}/versions/${snapshot._id}/restore`)
                  const [tableResponse, rowResponse] = await Promise.all([
                    api.get('/school/custom-tables'),
                    api.get(`/school/custom-tables/${tableId}/rows`),
                  ])
                  setTables(tableResponse.data.tables)
                  setRows(rowResponse.data.rows)
                  setNotice(`Restored ${snapshot.label}.`)
                }}
              >
                <strong>{snapshot.label}</strong>
                <span>{new Date(snapshot.createdAt).toLocaleString()}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="excel-status-bar" aria-label="Sheet status">
        <span>Ready</span>
        <span className={workbookSaveStatus === 'Save failed' ? 'excel-save-error' : ''}>{workbookSaveStatus}</span>
        <span>{rows.length} rows × {columns.length} columns</span>
        {rangeStart && rangeEnd && (
          <span>
            Count: {(() => {
              let count = 0
              for (let r = Math.min(rangeStart.row, rangeEnd.row); r <= Math.max(rangeStart.row, rangeEnd.row); r += 1) {
                for (let c = Math.min(rangeStart.column, rangeEnd.column); c <= Math.max(rangeStart.column, rangeEnd.column); c += 1) {
                  const row = rows[r]
                  const column = columns[c]
                  if (row && column && displayValue(row, column) !== '') count += 1
                }
              }
              return count
            })()}
          </span>
        )}
        <span>
          Sum: {(() => {
            let sum = 0
            for (const row of rows) {
              for (const column of columns) {
                if (column.type === 'number') {
                  const value = evaluateFormula(displayValue(row, column))
                  if (typeof value === 'number' && Number.isFinite(value)) sum += value
                }
              }
            }
            return sum
          })()}
        </span>
        <button type="button" onClick={() => setZoom((value) => Math.max(75, value - 25))}>−</button>
        <span>{zoom}%</span>
        <button type="button" onClick={() => setZoom((value) => Math.min(150, value + 25))}>+</button>
        <button type="button" title="Print sheet" onClick={printSheet}>Print</button>
      </div>

      <SheetTabBar
        sheets={sheetTabs}
        activeSheetId={table._id}
        onActiveSheet={(id) => {
          window.history.replaceState(null, '', `${window.location.pathname}?tab=customTables&table=${id}`)
          window.dispatchEvent(new CustomEvent('school-custom-table-selected', { detail: id }))
        }}
        onAdd={onAddSheet || onAddRow}
        onRename={(id, name) => void onRenameSheet?.(id, name)}
        onDuplicate={(id) => void onDuplicateSheet?.(id)}
        onHide={(id) => void onHideSheet?.(id)}
        onColor={(id, color) => void onColorSheet?.(id, color)}
        onReorder={(fromId, toId) => void onReorderSheet?.(fromId, toId)}
      />
    </div>
  )
}

function DynamicTablesPanel() {
  const [tables, setTables] = useState([])
  const [tableId, setTableId] = useState('')
  const [rows, setRows] = useState([])
  const [tableDrafts, setTableDrafts] = useState({})
  const [newTableName, setNewTableName] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [sheetColors, setSheetColors] = useState({})
  const [hiddenSheetIds, setHiddenSheetIds] = useState([])
  const table = tables.find((item) => item._id === tableId)
  const columns = table?.columns || []
  const tableName = tableDrafts[tableId] ?? table?.name ?? ''

  useEffect(() => {
    let active = true
    api.get('/school/custom-tables')
      .then(({ data }) => {
        if (!active) return
        setTables(data.tables)
        if (data.tables.length) {
          setTableId(data.tables[0]._id)
        }
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load custom school tables'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!tableId) {
      return undefined
    }
    let active = true
    api.get(`/school/custom-tables/${tableId}/rows`)
      .then(({ data }) => {
        if (active) {
          setRows(data.rows)
        }
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load table rows'))
      })
    return () => { active = false }
  }, [tableId])

  useEffect(() => {
    const selectTable = (event) => {
      const id = event.detail
      if (tables.some((item) => item._id === id)) setTableId(id)
    }
    window.addEventListener('school-custom-table-selected', selectTable)
    return () => window.removeEventListener('school-custom-table-selected', selectTable)
  }, [tables])

  const createTable = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { data } = await api.post('/school/custom-tables', { name: newTableName })
      setTables((current) => [...current, data.table].sort((a, b) => a.name.localeCompare(b.name)))
      setTableId(data.table._id)
      setRows(data.rows || [])
      setNewTableName('')
      setNotice(`Created table “${data.table.name}”.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to create table'))
    } finally {
      setSaving(false)
    }
  }

  const saveTableName = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { data } = await api.patch(`/school/custom-tables/${tableId}`, { name: tableName })
      setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
      setTableDrafts((current) => { const next = { ...current }; delete next[tableId]; return next })
      setNotice('Table name updated.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to rename table'))
    } finally {
      setSaving(false)
    }
  }

  const removeTable = async () => {
    if (!await confirmAction(`Delete “${table.name}” and all its rows? This cannot be undone.`, { confirmLabel: 'Delete table', destructive: true })) return
    try {
      await api.delete(`/school/custom-tables/${tableId}`)
      const remaining = tables.filter((item) => item._id !== tableId)
      setTables(remaining)
      setTableId(remaining[0]?._id || '')
      setRows([])
      setNotice('Table and its rows deleted.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete table'))
    }
  }

  const removeColumn = async (column) => {
    if (!await confirmAction(`Delete “${column.label}” and its values from every row?`, { confirmLabel: 'Delete column', destructive: true })) return
    try {
      const { data } = await api.delete(`/school/custom-tables/${tableId}/columns/${column._id}`)
      setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
      setNotice(`Deleted column “${column.label}”.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete column'))
    }
  }

  const addSpreadsheetColumn = async () => {
    const label = await promptAction('Name the new spreadsheet column', `Column ${columns.length + 1}`)
    if (!label?.trim()) return
    setSaving(true)
    setError('')
    try {
      const { data } = await api.post(`/school/custom-tables/${tableId}/columns`, { label: label.trim(), type: 'text', required: false })
      setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
      setNotice(`Added column “${data.column.label}”.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to add column'))
    } finally {
      setSaving(false)
    }
  }

  const addSpreadsheetRow = async () => {
    const values = Object.fromEntries(columns.map((column) => [column.key, typedValue(column, '')]))
    setSaving(true)
    setError('')
    try {
      const { data } = await api.post(`/school/custom-tables/${tableId}/rows`, { values })
      setRows((current) => [...current, data.row])
      setNotice('Added spreadsheet row.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to add row'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="empty-state">Loading custom tables...</div>
  return (
    <section className="school-admin-stack">
      <Feedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      <div className="card school-panel">
        <div className="school-panel-heading"><div><h2>Custom school tables</h2><p>Create school-specific tables and columns. Changes affect SMS data only.</p></div></div>
        <form className="school-admin-inline-form" onSubmit={createTable}>
          <label className="field"><span>New table name</span><input aria-label="New table name" className="input" value={newTableName} onChange={(event) => setNewTableName(event.target.value)} required maxLength={80} /></label>
          <button className="btn btn-primary" type="submit" disabled={saving}>Create table</button>
        </form>
        {tables.length > 0 ? (
          <div className="school-admin-table-selector">
            <label className="field"><span>Table</span><select className="select" value={tableId} onChange={(event) => setTableId(event.target.value)}>{tables.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
            <form className="school-admin-inline-form" onSubmit={saveTableName}>
              <label className="field"><span>Rename selected table</span><input className="input" value={tableName} onChange={(event) => setTableDrafts((current) => ({ ...current, [tableId]: event.target.value }))} maxLength={80} required /></label>
              <button className="btn btn-secondary" type="submit" disabled={saving || tableName === table?.name}>Save name</button>
              <button className="btn btn-danger" type="button" onClick={removeTable}>Delete table</button>
            </form>
          </div>
        ) : <p className="school-empty-inline">No custom tables yet.</p>}
      </div>

      {table && (
        <div className="card school-panel school-excel-table">
          <div className="school-panel-heading">
            <div>
              <h2>{table.name}</h2>
              <p>Edit the column names and types, add or delete rows and columns, then edit any cell directly.</p>
            </div>
          </div>
          <ExcelSheet
            table={table}
            tableId={tableId}
            columns={columns}
            rows={rows}
            setRows={setRows}
            setTables={setTables}
            saving={saving}
            setSaving={setSaving}
            setError={setError}
            setNotice={setNotice}
            onAddRow={addSpreadsheetRow}
            onAddColumn={addSpreadsheetColumn}
            onRenameColumn={async (columnKey, label) => {
              const column = columns.find((item) => item.key === columnKey)
              if (!column) return
              const { data } = await api.patch(`/school/custom-tables/${tableId}/columns/${column._id}`, {
                label,
                type: column.type,
                required: column.required,
              })
              setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
              setNotice(`Renamed column to “${label}”.`)
            }}
            onChangeColumnType={async (columnKey, type) => {
              const column = columns.find((item) => item.key === columnKey)
              if (!column) return
              const { data } = await api.patch(`/school/custom-tables/${tableId}/columns/${column._id}`, {
                label: column.label,
                type,
                required: column.required,
              })
              setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
              setNotice(`Changed ${column.label} to ${type}.`)
            }}
            onChangeColumnRequired={async (columnKey, required) => {
              const column = columns.find((item) => item.key === columnKey)
              if (!column) return
              const { data } = await api.patch(`/school/custom-tables/${tableId}/columns/${column._id}`, {
                label: column.label,
                type: column.type,
                required,
              })
              setTables((current) => current.map((item) => item._id === tableId ? data.table : item))
              setNotice(`${column.label} is now ${required ? 'required' : 'optional'}.`)
            }}
            onDeleteColumn={(columnKey) => {
              const column = columns.find((item) => item.key === columnKey)
              if (column) void removeColumn(column)
            }}
            onDeleteRow={async (row) => {
              if (!await confirmAction('Delete this row?', { confirmLabel: 'Delete row', destructive: true })) return
              await api.delete(`/school/custom-tables/${tableId}/rows/${row._id}`)
              setRows((current) => current.filter((item) => item._id !== row._id))
              setNotice('Row deleted.')
            }}
            sheetTabs={tables.map((item) => ({
              id: item._id,
              name: item.name,
              color: sheetColors[item._id] || '#217346',
              hidden: hiddenSheetIds.includes(item._id),
            }))}
            onAddSheet={() => {
              setNewTableName('')
              document.querySelector('[aria-label="New table name"]')?.focus()
            }}
            onRenameSheet={async (id, name) => {
              const { data } = await api.patch(`/school/custom-tables/${id}`, { name })
              setTables((current) => current.map((item) => item._id === id ? data.table : item))
              setNotice(`Sheet renamed to “${name}”.`)
            }}
            onDuplicateSheet={async (id) => {
              const { data } = await api.post(`/school/custom-tables/${id}/duplicate`)
              setTables((current) => [...current, data.table])
              setTableId(data.table._id)
              setRows(data.rows || [])
              setNotice(`Duplicated sheet “${data.table.name}”.`)
            }}
            onHideSheet={async (id) => {
              const item = tables.find((tableItem) => tableItem._id === id)
              if (!item) return
              const isHidden = !hiddenSheetIds.includes(id)
              await api.patch(`/school/custom-tables/${id}`, { isHidden })
              setHiddenSheetIds((current) =>
                isHidden ? [...current, id] : current.filter((itemId) => itemId !== id)
              )
            }}
            onColorSheet={async (id, color) => {
              await api.patch(`/school/custom-tables/${id}`, { color })
              setSheetColors((current) => ({ ...current, [id]: color }))
            }}
            onReorderSheet={(fromId, toId) => {
              setTables((current) => {
                const copy = [...current]
                const fromIndex = copy.findIndex((item) => item._id === fromId)
                const toIndex = copy.findIndex((item) => item._id === toId)
                if (fromIndex < 0 || toIndex < 0) return current
                const [moved] = copy.splice(fromIndex, 1)
                copy.splice(toIndex, 0, moved)
                Promise.all(copy.map((item, index) =>
                  api.patch(`/school/custom-tables/${item._id}`, { index })
                ))
                return copy
              })
            }}
          />
        </div>
      )}
    </section>
  )
}

function SchoolUsersPanel() {
  const { user: currentUser, can } = useAuth()
  const isSuperAdmin = currentUser?.role === 'superadmin'
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [drafts, setDrafts] = useState({})
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'student', specialization: '', subjectsText: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ pages: 1, total: 0 })
  const canChangeRoles = isSuperAdmin || can('admin.users.roles.update')

  useEffect(() => {
    let active = true
    api.get('/admin/users', { params: { page, limit: 25, search } })
      .then(({ data }) => {
        if (!active) return
        setUsers(data.users)
        setPagination(data.pagination)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load shared LMS accounts'))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, search])

  const createAccount = async (event) => {
    event.preventDefault()
    setSaving('new')
    setError('')
    try {
      const { data } = await api.post('/admin/users', {
        ...newUser,
        subjects: newUser.subjectsText.split(',').map((subject) => subject.trim()).filter(Boolean),
      })
      setUsers((current) => [data.user, ...current])
      setNewUser({ name: '', email: '', password: '', role: 'student', specialization: '', subjectsText: '' })
      setNotice('Shared LMS account created.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to create account'))
    } finally {
      setSaving('')
    }
  }

  const saveDetails = async (target) => {
    const draft = drafts[target._id]
    if (!draft) return
    setSaving(target._id)
    setError('')
    try {
      const { data } = await api.patch(`/admin/users/${target._id}`, {
        name: draft.name,
        email: draft.email,
        specialization: draft.specialization,
        subjects: (draft.subjectsText || '').split(',').map((subject) => subject.trim()).filter(Boolean),
      })
      setUsers((current) => current.map((item) => item._id === target._id ? data.user : item))
      setDrafts((current) => { const next = { ...current }; delete next[target._id]; return next })
      setNotice(`Updated ${data.user.email}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update account details'))
    } finally {
      setSaving('')
    }
  }

  const saveRole = async (target) => {
    const role = drafts[target._id]?.role || target.role
    if (role === target.role) return
    setSaving(target._id)
    setError('')
    try {
      const { data } = await api.patch(`/admin/users/${target._id}/role`, { role })
      setUsers((current) => current.map((item) => item._id === target._id ? data.user : item))
      setDrafts((current) => { const next = { ...current }; delete next[target._id]; return next })
      setNotice(`Updated ${data.user.email} to ${roleLabel(role)}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update account role'))
    } finally {
      setSaving('')
    }
  }

  const changeStatus = async (target) => {
    setSaving(target._id)
    setError('')
    try {
      const { data } = await api.patch(`/admin/users/${target._id}/status`, { isActive: !target.isActive })
      setUsers((current) => current.map((item) => item._id === target._id ? data.user : item))
      setNotice(`${target.email} ${target.isActive ? 'suspended' : 'reactivated'}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update account status'))
    } finally {
      setSaving('')
    }
  }

  const deleteAccount = async (target) => {
    if (!await confirmAction(`Permanently delete ${target.email}? This may also remove LMS learning records.`, { confirmLabel: 'Delete account', destructive: true })) return
    if (await promptAction('Type DELETE to confirm permanent account deletion.') !== 'DELETE') return
    setSaving(target._id)
    setError('')
    try {
      await api.delete(`/admin/users/${target._id}`)
      setUsers((current) => current.filter((item) => item._id !== target._id))
      setPagination((current) => ({ ...current, total: Math.max(0, current.total - 1) }))
      setNotice(`Deleted ${target.email}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete account'))
    } finally {
      setSaving('')
    }
  }

  return (
    <section className="card school-panel">
      <div className="school-panel-heading"><div><h2>Users &amp; roles</h2><p>These are shared LMS accounts. Changes to names, roles, status, or deletion affect access across both systems.</p></div><span>{pagination.total} accounts</span></div>
      <Feedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      {isSuperAdmin && (
        <form className="school-admin-inline-form" onSubmit={createAccount}>
          <label className="field"><span>Name</span><input className="input" value={newUser.name} onChange={(event) => setNewUser((current) => ({ ...current, name: event.target.value }))} required minLength={2} maxLength={242} /></label>
          <label className="field"><span>Email</span><input className="input" type="email" value={newUser.email} onChange={(event) => setNewUser((current) => ({ ...current, email: event.target.value }))} required /></label>
          <label className="field"><span>Initial password</span><input className="input" type="password" value={newUser.password} onChange={(event) => setNewUser((current) => ({ ...current, password: event.target.value }))} required minLength={8} /></label>
          <label className="field"><span>Role</span><select className="select" value={newUser.role} onChange={(event) => setNewUser((current) => ({ ...current, role: event.target.value }))}><option value="student">Student</option><option value="instructor">Instructor</option><option value="admin">Sub Admin</option><option value="superadmin">Super Admin</option></select></label>
          {newUser.role === 'instructor' && <>
            <label className="field"><span>Subject specialization</span><input className="input" value={newUser.specialization} onChange={(event) => setNewUser((current) => ({ ...current, specialization: event.target.value }))} maxLength={160} /></label>
            <label className="field"><span>Subjects (comma separated)</span><input className="input" value={newUser.subjectsText} onChange={(event) => setNewUser((current) => ({ ...current, subjectsText: event.target.value }))} /></label>
          </>}
          <button className="btn btn-primary" type="submit" disabled={saving === 'new'}>Create shared account</button>
        </form>
      )}
      <div className="school-admin-toolbar">
        <input className="input" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search name or email" aria-label="Search shared accounts" />
      </div>
      {loading ? <div className="empty-state">Loading accounts...</div> : users.length === 0 ? <div className="empty-state">No accounts found.</div> : (
        <div className="school-table-wrap"><table className="school-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Specialization</th><th>Subjects</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{users.map((target) => {
            const draft = drafts[target._id] || { ...target, specialization: target.specialization || '', subjectsText: (target.subjects || []).join(', ') }
            const canManageRole = canChangeRoles && target._id !== currentUser?._id && (isSuperAdmin || ['student', 'instructor'].includes(target.role))
            return <tr key={target._id}>
              <td>{isSuperAdmin ? <input className="input" aria-label={`Name for ${target.email}`} value={draft.name} onChange={(event) => setDrafts((current) => ({ ...current, [target._id]: { ...draft, name: event.target.value } }))} /> : target.name}</td>
              <td>{isSuperAdmin ? <input className="input" aria-label={`Email for ${target.name}`} type="email" value={draft.email} onChange={(event) => setDrafts((current) => ({ ...current, [target._id]: { ...draft, email: event.target.value } }))} /> : target.email}</td>
              <td>{canManageRole ? <select className="select" value={draft.role} onChange={(event) => setDrafts((current) => ({ ...current, [target._id]: { ...draft, role: event.target.value } }))}>{(isSuperAdmin ? ['student', 'instructor', 'admin', 'superadmin'] : ['student', 'instructor']).map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</select> : roleLabel(target.role)}</td>
              <td>{target.role === 'instructor' ? isSuperAdmin ? <input className="input" aria-label={`Specialization for ${target.name}`} value={draft.specialization} onChange={(event) => setDrafts((current) => ({ ...current, [target._id]: { ...draft, specialization: event.target.value } }))} maxLength={160} /> : target.specialization || (target.subjects || []).join(', ') || '—' : '—'}</td>
              <td>{target.role === 'instructor' ? isSuperAdmin ? <input className="input" aria-label={`Subjects for ${target.name}`} value={draft.subjectsText} onChange={(event) => setDrafts((current) => ({ ...current, [target._id]: { ...draft, subjectsText: event.target.value } }))} /> : (target.subjects || []).join(', ') || '—' : '—'}</td>
              <td><span className={`school-status ${target.isActive ? 'is-active' : 'is-inactive'}`}>{target.isActive ? 'Active' : 'Suspended'}</span></td>
              <td className="school-actions">
                {isSuperAdmin && <button className="school-text-button" type="button" disabled={saving === target._id || (draft.name === target.name && draft.email === target.email && draft.specialization === (target.specialization || '') && draft.subjectsText === (target.subjects || []).join(', '))} onClick={() => saveDetails(target)}>Save details</button>}
                {canManageRole && <button className="school-text-button" type="button" disabled={saving === target._id || draft.role === target.role} onClick={() => saveRole(target)}>Save role</button>}
                {isSuperAdmin && target._id !== currentUser?._id && <>
                  <button className="school-text-button" type="button" disabled={saving === target._id} onClick={() => changeStatus(target)}>{target.isActive ? 'Suspend' : 'Reactivate'}</button>
                  <button className="school-text-button danger" type="button" disabled={saving === target._id} onClick={() => deleteAccount(target)}>Delete</button>
                </>}
              </td>
            </tr>
          })}</tbody>
        </table></div>
      )}
      <SchoolPagination page={page} pages={pagination.pages || 1} total={pagination.total || 0} onPageChange={setPage} />
    </section>
  )
}

function SchoolEnrollmentsPanel() {
  const [enrollments, setEnrollments] = useState([])
  const [students, setStudents] = useState([])
  const [courses, setCourses] = useState([])
  const [draft, setDraft] = useState({ studentId: '', courseId: '' })
  const [rowDrafts, setRowDrafts] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ pages: 1, total: 0 })

  const loadData = async () => {
    const [enrollmentResponse, studentResponse, courseResponse] = await fetchEnrollmentData(page, search)
    setEnrollments(enrollmentResponse.data.enrollments)
    setPagination(enrollmentResponse.data.pagination)
    setStudents(studentResponse.data.users)
    setCourses(courseResponse.data.courses.filter((course) => course.status !== 'archived'))
  }

  useEffect(() => {
    let active = true
    fetchEnrollmentData(page, search)
      .then(([enrollmentResponse, studentResponse, courseResponse]) => {
        if (!active) return
        setEnrollments(enrollmentResponse.data.enrollments)
        setPagination(enrollmentResponse.data.pagination)
        setStudents(studentResponse.data.users)
        setCourses(courseResponse.data.courses.filter((course) => course.status !== 'archived'))
      })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, 'Unable to load enrollments')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, search])

  const createEnrollment = async (event) => {
    event.preventDefault()
    setSaving('new')
    setError('')
    try {
      await api.post('/admin/enrollments', draft)
      await loadData()
      setDraft({ studentId: '', courseId: '' })
      setNotice('Enrollment created.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to create enrollment'))
    } finally {
      setSaving('')
    }
  }

  const saveEnrollment = async (enrollment) => {
    const values = rowDrafts[enrollment._id]
    if (!values) return
    setSaving(enrollment._id)
    setError('')
    try {
      const payload = {
        studentId: values.studentId,
        courseId: values.courseId,
        accessType: values.accessType,
        accessExpiresAt: values.accessExpiresAt || null,
        progress: Number(values.progress),
      }
      const { data } = await api.patch(`/admin/enrollments/${enrollment._id}`, payload)
      setEnrollments((current) => current.map((item) => item._id === enrollment._id ? data.enrollment : item))
      setRowDrafts((current) => { const next = { ...current }; delete next[enrollment._id]; return next })
      setNotice('Enrollment updated.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update enrollment'))
    } finally {
      setSaving('')
    }
  }

  const deleteEnrollment = async (enrollment) => {
    const label = `${enrollment.student?.email || 'student'} in ${enrollment.course?.title || 'course'}`
    if (!await confirmAction(`Remove enrollment for ${label}? Progress will also be deleted.`, { confirmLabel: 'Remove enrollment', destructive: true })) return
    setSaving(enrollment._id)
    setError('')
    try {
      await api.delete(`/admin/enrollments/${enrollment._id}`)
      setEnrollments((current) => current.filter((item) => item._id !== enrollment._id))
      setPagination((current) => ({ ...current, total: Math.max(0, current.total - 1) }))
      setNotice('Enrollment removed.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete enrollment'))
    } finally {
      setSaving('')
    }
  }

  return (
    <section className="card school-panel">
      <div className="school-panel-heading"><div><h2>Enrollments</h2><p>Manage shared LMS course enrollments. Edits affect LMS course access and progress.</p></div><span>{pagination.total} total</span></div>
      <Feedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      <form className="school-admin-inline-form" onSubmit={createEnrollment}>
        <label className="field"><span>Student account</span><select className="select" required value={draft.studentId} onChange={(event) => setDraft((current) => ({ ...current, studentId: event.target.value }))}><option value="">Choose student</option>{students.map((student) => <option value={student._id} key={student._id}>{student.name} · {student.email}</option>)}</select></label>
        <label className="field"><span>Course</span><select className="select" required value={draft.courseId} onChange={(event) => setDraft((current) => ({ ...current, courseId: event.target.value }))}><option value="">Choose course</option>{courses.map((course) => <option value={course._id} key={course._id}>{course.title}</option>)}</select></label>
        <button className="btn btn-primary" type="submit" disabled={saving === 'new' || !students.length || !courses.length}>Add enrollment</button>
      </form>
      <div className="school-admin-toolbar"><input className="input" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search student or course" aria-label="Search enrollments" /></div>
      {loading ? <div className="empty-state">Loading enrollments...</div> : enrollments.length === 0 ? <div className="empty-state">No enrollments yet.</div> : (
        <div className="school-table-wrap"><table className="school-table"><thead><tr><th>Student</th><th>Course</th><th>Access</th><th>Expires</th><th>Progress</th><th>Actions</th></tr></thead>
          <tbody>{enrollments.map((enrollment) => {
            const values = rowDrafts[enrollment._id] || {
              studentId: enrollment.student?._id || '',
              courseId: enrollment.course?._id || '',
              accessType: enrollment.accessType || 'free',
              accessExpiresAt: enrollment.accessExpiresAt?.slice(0, 10) || '',
              progress: enrollment.progress || 0,
            }
            return <tr key={enrollment._id}>
              <td><select className="select" value={values.studentId} onChange={(event) => setRowDrafts((current) => ({ ...current, [enrollment._id]: { ...values, studentId: event.target.value } }))}>{students.map((student) => <option key={student._id} value={student._id}>{student.name}</option>)}</select></td>
              <td><select className="select" value={values.courseId} onChange={(event) => setRowDrafts((current) => ({ ...current, [enrollment._id]: { ...values, courseId: event.target.value } }))}>{courses.map((course) => <option key={course._id} value={course._id}>{course.title}</option>)}</select></td>
              <td><select className="select" value={values.accessType} onChange={(event) => setRowDrafts((current) => ({ ...current, [enrollment._id]: { ...values, accessType: event.target.value } }))}><option value="free">Free</option><option value="one_time">One-time</option><option value="subscription">Subscription</option></select></td>
              <td><input className="input" type="date" value={values.accessExpiresAt} onChange={(event) => setRowDrafts((current) => ({ ...current, [enrollment._id]: { ...values, accessExpiresAt: event.target.value } }))} /></td>
              <td><input className="input" type="number" min="0" max="100" value={values.progress} onChange={(event) => setRowDrafts((current) => ({ ...current, [enrollment._id]: { ...values, progress: event.target.value } }))} /></td>
              <td className="school-actions"><button className="school-text-button" type="button" disabled={saving === enrollment._id || !rowDrafts[enrollment._id]} onClick={() => saveEnrollment(enrollment)}>Save</button><button className="school-text-button danger" type="button" disabled={saving === enrollment._id} onClick={() => deleteEnrollment(enrollment)}>Delete</button></td>
            </tr>
          })}</tbody>
        </table></div>
      )}
      <SchoolPagination page={page} pages={pagination.pages || 1} total={pagination.total || 0} onPageChange={setPage} />
    </section>
  )
}

function SchoolAuditPanel() {
  const { user } = useAuth()
  const isSuperAdmin = user?.role === 'superadmin'
  const [logs, setLogs] = useState([])
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const dateParams = {
      from: from ? new Date(from).toISOString() : undefined,
      to: to ? new Date(to).toISOString() : undefined,
    }
    const requests = [
      api.get('/school/audit-history', { params: { page: 1, limit: 100, search, ...dateParams } }),
      isSuperAdmin
        ? api.get('/admin/audit-logs', { params: { page: 1, limit: 100, search, ...dateParams } })
        : Promise.resolve({ data: { logs: [] } }),
    ]
    Promise.all(requests)
      .then(([schoolResponse, adminResponse]) => {
        if (active) setLogs([...schoolResponse.data.logs, ...adminResponse.data.logs]
          .sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt)))
      })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, 'Unable to load school audit history')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [from, isSuperAdmin, search, to])

  return (
    <section className="card school-panel">
      <div className="school-panel-heading"><div><h2>School audit history</h2><p>Append-only record of school-management changes. Entries cannot be edited or deleted.</p></div></div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="school-admin-toolbar">
        <input className="input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search actor, action, or record" aria-label="Search school audit history" />
        <label className="field"><span>From</span><input className="input" type="datetime-local" step="1" aria-label="School audit history from date and time" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="field"><span>To</span><input className="input" type="datetime-local" step="1" aria-label="School audit history to date and time" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      </div>
      {loading ? <div className="empty-state">Loading audit history...</div> : logs.length === 0 ? <div className="empty-state">No audit entries found.</div> : (
        <div className="school-audit-list">{logs.map((log) => <article className="school-audit-row" key={log._id}>
          <div><strong>{log.action.replaceAll('.', ' ')}</strong><span>{log.entityType} · {log.entityName}</span></div>
          <div><span>By {log.actorName} ({log.actorEmail})</span><small>{log.details}</small></div>
          <time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time>
        </article>)}</div>
      )}
    </section>
  )
}

function SavedReportsPanel({ classes }) {
  const [reports, setReports] = useState([])
  const [drafts, setDrafts] = useState({})
  const [newReport, setNewReport] = useState({ name: '', type: 'enrollment', class: '', startDate: '', endDate: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.get('/school/reports')
      .then(({ data }) => { if (active) setReports(data.reports) })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, 'Unable to load saved reports')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const createReport = async (event) => {
    event.preventDefault()
    setSaving('new')
    setError('')
    try {
      const { data } = await api.post('/school/reports', newReport)
      setReports((current) => [data.report, ...current])
      setNewReport({ name: '', type: 'enrollment', class: '', startDate: '', endDate: '' })
      setNotice('Saved report definition created.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to create saved report'))
    } finally {
      setSaving('')
    }
  }

  const saveReport = async (report) => {
    const values = drafts[report._id]
    if (!values) return
    setSaving(report._id)
    setError('')
    try {
      const { data } = await api.patch(`/school/reports/${report._id}`, values)
      setReports((current) => current.map((item) => item._id === report._id ? data.report : item))
      setDrafts((current) => { const next = { ...current }; delete next[report._id]; return next })
      setNotice('Saved report definition updated.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update saved report'))
    } finally {
      setSaving('')
    }
  }

  const deleteReport = async (report) => {
    if (!await confirmAction(`Delete saved report “${report.name}”?`, { confirmLabel: 'Delete report', destructive: true })) return
    try {
      await api.delete(`/school/reports/${report._id}`)
      setReports((current) => current.filter((item) => item._id !== report._id))
      setNotice('Saved report definition deleted.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete saved report'))
    }
  }

  const typeOptions = [
    ['enrollment', 'Student enrollment'],
    ['attendance', 'Attendance'],
    ['fee_collection', 'Fee collection'],
    ['outstanding_balances', 'Outstanding fee balances'],
    ['examination_performance', 'Examination performance'],
  ]
  const renderType = (value, onChange) => <select className="select" value={value} onChange={(event) => onChange(event.target.value)}>{typeOptions.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select>
  const renderClass = (value, onChange) => <select className="select" value={value} onChange={(event) => onChange(event.target.value)}><option value="">All classes</option>{classes.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name}</option>)}</select>

  return (
    <section className="card school-panel">
      <div className="school-panel-heading"><div><h2>Saved report definitions</h2><p>Create and maintain report templates with class and date filters.</p></div></div>
      <Feedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      <form className="school-admin-inline-form" onSubmit={createReport}>
        <label className="field"><span>Report name</span><input className="input" value={newReport.name} onChange={(event) => setNewReport((current) => ({ ...current, name: event.target.value }))} maxLength={100} required /></label>
        <label className="field"><span>Report type</span>{renderType(newReport.type, (type) => setNewReport((current) => ({ ...current, type })))}</label>
        <label className="field"><span>Class</span>{renderClass(newReport.class, (classId) => setNewReport((current) => ({ ...current, class: classId })))}</label>
        <label className="field"><span>From</span><input className="input" type="date" value={newReport.startDate} onChange={(event) => setNewReport((current) => ({ ...current, startDate: event.target.value }))} /></label>
        <label className="field"><span>To</span><input className="input" type="date" value={newReport.endDate} onChange={(event) => setNewReport((current) => ({ ...current, endDate: event.target.value }))} /></label>
        <button className="btn btn-primary" type="submit" disabled={saving === 'new'}>Save report</button>
      </form>
      {loading ? <div className="empty-state">Loading saved reports...</div> : reports.length === 0 ? <div className="empty-state">No saved report definitions.</div> : (
        <div className="school-table-wrap"><table className="school-table"><thead><tr><th>Name</th><th>Report type</th><th>Class</th><th>From</th><th>To</th><th>Actions</th></tr></thead>
          <tbody>{reports.map((report) => {
            const current = drafts[report._id] || {
              name: report.name,
              type: report.type,
              class: report.class?._id || '',
              startDate: report.startDate || '',
              endDate: report.endDate || '',
            }
            return <tr key={report._id}>
              <td><input className="input" value={current.name} onChange={(event) => setDrafts((all) => ({ ...all, [report._id]: { ...current, name: event.target.value } }))} /></td>
              <td>{renderType(current.type, (type) => setDrafts((all) => ({ ...all, [report._id]: { ...current, type } })))}</td>
              <td>{renderClass(current.class, (classId) => setDrafts((all) => ({ ...all, [report._id]: { ...current, class: classId } })))}</td>
              <td><input className="input" type="date" value={current.startDate} onChange={(event) => setDrafts((all) => ({ ...all, [report._id]: { ...current, startDate: event.target.value } }))} /></td>
              <td><input className="input" type="date" value={current.endDate} onChange={(event) => setDrafts((all) => ({ ...all, [report._id]: { ...current, endDate: event.target.value } }))} /></td>
              <td className="school-actions"><button className="school-text-button" type="button" disabled={saving === report._id || !drafts[report._id]} onClick={() => saveReport(report)}>Save</button><button className="school-text-button danger" type="button" onClick={() => deleteReport(report)}>Delete</button></td>
            </tr>
          })}</tbody>
        </table></div>
      )}
    </section>
  )
}

function SchoolBrandingPanel({ onBrandingChange }) {
  const [branding, setBranding] = useState({ primaryColor: '#1d4ed8', backgroundColor: '', textColor: '', logoUrl: '' })
  const [fieldLabels, setFieldLabels] = useState(DEFAULT_SCHOOL_FIELD_LABELS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingLabels, setSavingLabels] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.get('/school/branding')
      .then(({ data }) => {
        if (!active) return
        setBranding(data)
        setFieldLabels({ ...DEFAULT_SCHOOL_FIELD_LABELS, ...data.fieldLabels })
        onBrandingChange(data)
      })
      .catch((requestError) => { if (active) setError(errorMessage(requestError, 'Unable to load school branding')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [onBrandingChange])

  const update = (field, value) => setBranding((current) => ({ ...current, [field]: value }))
  const updateFieldLabel = (key, value) => setFieldLabels((current) => ({ ...current, [key]: value }))
  const save = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { data } = await api.patch('/school/branding', {
        primaryColor: branding.primaryColor,
        backgroundColor: branding.backgroundColor,
        textColor: branding.textColor,
      })
      const next = { ...data, fieldLabels: branding.fieldLabels || DEFAULT_SCHOOL_FIELD_LABELS }
      setBranding(next)
      onBrandingChange(next)
      setNotice('School colors saved. The LMS logo and identity remain managed in LMS Branding.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save school branding'))
    } finally {
      setSaving(false)
    }
  }
  const saveFieldLabels = async (event) => {
    event.preventDefault()
    setSavingLabels(true)
    setError('')
    try {
      const { data } = await api.patch('/school/branding', { fieldLabels })
      setFieldLabels(data.fieldLabels)
      const next = { ...branding, ...data, fieldLabels: data.fieldLabels }
      setBranding(next)
      onBrandingChange(next)
      setNotice('School terminology saved for all users.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save school terminology'))
    } finally {
      setSavingLabels(false)
    }
  }
  if (loading) return <div className="empty-state">Loading school branding...</div>
  return (
    <section className="school-admin-stack">
      <Feedback error={error} notice={notice} onDismiss={() => { setError(''); setNotice('') }} />
      <form className="card school-panel school-branding-form" onSubmit={save}>
        <div className="school-panel-heading"><div><h2>School branding</h2><p>These colors affect the School Management area only. Use LMS Branding for the shared school logo and identity.</p></div></div>
        {[
          ['primaryColor', 'Primary color', '#1d4ed8'],
          ['backgroundColor', 'School page background', '#f6f8fc'],
          ['textColor', 'School text color', '#172033'],
        ].map(([field, label, fallback]) => <label className="branding-color-field" key={field}>
          <span>{label}</span>
          <input type="color" value={branding[field] || fallback} onChange={(event) => update(field, event.target.value)} />
          <code>{branding[field] || 'Using system default'}</code>
          {field !== 'primaryColor' && branding[field] && <button className="school-text-button" type="button" onClick={() => update(field, '')}>Reset</button>}
        </label>)}
        <button className="btn btn-primary" type="submit" disabled={saving}>Save school branding</button>
      </form>
      <form className="card school-panel school-terminology-form" onSubmit={saveFieldLabels}>
        <div className="school-panel-heading">
          <div>
            <h2>School terminology</h2>
            <p>Customize field and section names for your school, college, university, or organization. These labels affect the interface only; stored records are unchanged.</p>
          </div>
        </div>
        <div className="school-terminology-grid">
          {SCHOOL_FIELD_LABEL_OPTIONS.map(([key, description]) => (
            <label className="field" key={key}>
              <span>{description}</span>
              <input
                className="input"
                value={fieldLabels[key] ?? DEFAULT_SCHOOL_FIELD_LABELS[key]}
                maxLength={80}
                required
                onChange={(event) => updateFieldLabel(key, event.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="school-form-actions">
          <button className="btn btn-secondary" type="button" onClick={() => setFieldLabels(DEFAULT_SCHOOL_FIELD_LABELS)}>
            Restore defaults
          </button>
          <button className="btn btn-primary" type="submit" disabled={savingLabels}>
            {savingLabels ? 'Saving…' : 'Save terminology'}
          </button>
        </div>
      </form>
    </section>
  )
}

export {
  DynamicTablesPanel,
  SchoolAuditPanel,
  SchoolBrandingPanel,
  SchoolEnrollmentsPanel,
  SavedReportsPanel,
  SchoolUsersPanel,
}
