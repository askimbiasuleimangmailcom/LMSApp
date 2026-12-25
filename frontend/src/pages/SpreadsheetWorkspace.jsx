import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import api from '../services/api.js'
import { VirtualSpreadsheetGrid } from '../components/grid/VirtualSpreadsheetGrid'
import { useDirtyCellPersistence } from '../spreadsheet/useDirtyCellPersistence'
import { useSpreadsheetCollaboration } from '../spreadsheet/useSpreadsheetCollaboration'
import { useWorkbookStore } from '../spreadsheet/workbookStore'

const columns = Array.from({ length: 1000 }, (_, index) => ({
  id: `column-${index}`,
  label: '',
  type: 'text',
  width: 150,
}))

const errorMessage = (error, fallback) => error?.response?.data?.message || error?.message || fallback

const objectFromMap = (value) => {
  if (value instanceof Map) return Object.fromEntries(value.entries())
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

const dimensionRecord = (value) => Object.fromEntries(
  Object.entries(objectFromMap(value))
    .map(([index, size]) => [Number(index), Number(size)])
    .filter(([index, size]) => Number.isInteger(index) && Number.isFinite(size)),
)

const normalizeSheetCell = (cell) => ({
  v: cell?.v ?? null,
  f: typeof cell?.f === 'string' ? cell.f : '',
  s: cell?.s && typeof cell.s === 'object' ? cell.s : {},
  validation: cell?.validation ?? undefined,
  comment: typeof cell?.comment === 'string' ? cell.comment : undefined,
})

function SpreadsheetWorkspace() {
  const [workbooks, setWorkbooks] = useState([])
  const [selectedWorkbookId, setSelectedWorkbookId] = useState('')
  const [activeWorkbook, setActiveWorkbook] = useState(null)
  const [title, setTitle] = useState('')
  const [loadingList, setLoadingList] = useState(true)
  const [loadingWorkbook, setLoadingWorkbook] = useState(false)
  const [error, setError] = useState('')
  const loadSequence = useRef(0)

  const cells = useWorkbookStore((state) => state.cells)
  const activeSheetId = useWorkbookStore((state) => state.activeSheetId)
  const layout = useWorkbookStore((state) => state.layout)
  const saveStatus = useWorkbookStore((state) => state.saveStatus)
  const activeWorkbookId = useWorkbookStore((state) => state.activeWorkbookId)
  const canEdit = Boolean(activeWorkbook && activeWorkbook.role !== 'viewer')
  const isLoadedWorkbook = Boolean(activeWorkbook && activeWorkbookId === selectedWorkbookId)

  useDirtyCellPersistence(selectedWorkbookId)
  const collaboration = useSpreadsheetCollaboration(selectedWorkbookId)

  const loadWorkbook = useCallback(async (workbookId) => {
    const sequence = ++loadSequence.current
    setSelectedWorkbookId(workbookId)
    setLoadingWorkbook(true)
    setError('')
    try {
      const { data } = await api.get(`/workbooks/${workbookId}`)
      if (sequence !== loadSequence.current) return
      const workbook = data.workbook
      const sheetInfos = (workbook.sheets || []).map((sheet) => ({
        sheetId: sheet.sheetId,
        name: sheet.name,
        index: sheet.index,
        color: sheet.color || '#217346',
        isHidden: Boolean(sheet.isHidden),
        isProtected: Boolean(sheet.isProtected),
      }))
      const sheetData = Array.isArray(data.sheets) ? data.sheets : []
      const loadedCells = {}
      for (const sheet of sheetData) {
        const sheetId = sheet.sheetId
        const entries = Object.entries(objectFromMap(sheet.cells))
        for (const [address, value] of entries) {
          const match = /^row:(\d+):(\d+)$/.exec(address)
          if (!match) continue
          loadedCells[`${sheetId}:${Number(match[1])}:${Number(match[2])}`] = normalizeSheetCell(value)
        }
      }
      const firstSheet = sheetInfos.find((sheet) => !sheet.isHidden) || sheetInfos[0]
      const firstSheetData = sheetData.find((sheet) => sheet.sheetId === firstSheet?.sheetId)
      useWorkbookStore.getState().loadWorkbook(
        workbookId,
        sheetInfos,
        loadedCells,
        {
          columnWidths: dimensionRecord(firstSheetData?.columnWidths),
          rowHeights: dimensionRecord(firstSheetData?.rowHeights),
        },
      )
      setActiveWorkbook({ ...workbook, role: data.role })
    } catch (loadError) {
      if (sequence === loadSequence.current) setError(errorMessage(loadError, 'Could not load this workbook.'))
    } finally {
      if (sequence === loadSequence.current) setLoadingWorkbook(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const loadWorkbooks = async () => {
      setLoadingList(true)
      try {
        const { data } = await api.get('/workbooks')
        if (!active) return
        const items = Array.isArray(data.workbooks) ? data.workbooks : []
        setWorkbooks(items)
        if (items.length) {
          await loadWorkbook(items[0]._id)
        }
      } catch (listError) {
        if (active) setError(errorMessage(listError, 'Could not load your workbooks.'))
      } finally {
        if (active) setLoadingList(false)
      }
    }
    void loadWorkbooks()
    return () => {
      active = false
      loadSequence.current += 1
    }
  }, [loadWorkbook])

  const createWorkbook = async (event) => {
    event.preventDefault()
    const workbookTitle = title.trim() || 'Untitled workbook'
    try {
      const { data } = await api.post('/workbooks', { title: workbookTitle })
      const workbook = data.workbook
      setWorkbooks((current) => [workbook, ...current.filter((item) => item._id !== workbook._id)])
      setTitle('')
      await loadWorkbook(workbook._id)
    } catch (createError) {
      setError(errorMessage(createError, 'Could not create the workbook.'))
    }
  }

  const commitCellChanges = useCallback((changes) => {
    if (!canEdit || !activeSheetId || activeWorkbookId !== selectedWorkbookId) return
    if (changes.length > 5000) {
      throw new Error('A single edit cannot update more than 5,000 cells.')
    }
    const store = useWorkbookStore.getState()
    const beforeCells = {}
    const afterCells = {}
    const cellsToSet = changes.map(({ row, column, value }) => {
      const address = `row:${row}:${column}`
      const existing = store.cells[`${activeSheetId}:${row}:${column}`]
      beforeCells[address] = existing || null
      const next = {
        ...(existing || { v: null, f: '', s: {} }),
        v: value,
        f: typeof value === 'string' && value.startsWith('=') ? value : '',
      }
      afterCells[address] = next
      return { row, column, cell: next }
    })
    store.executeCommand({
      label: changes.length === 1 ? 'Edit cell' : 'Edit cells',
      sheetId: activeSheetId,
      before: { cells: beforeCells, styles: {} },
      after: { cells: afterCells, styles: {} },
    })
    store.setCells(activeSheetId, cellsToSet)
    collaboration.updateCells(activeSheetId, cellsToSet.map(({ row, column, cell }) => ({
      row,
      column,
      value: cell,
    })))
    setError('')
  }, [activeSheetId, activeWorkbookId, canEdit, collaboration, selectedWorkbookId])

  const persistLayout = useCallback(async (nextLayout) => {
    if (!canEdit || !activeSheetId || activeWorkbookId !== selectedWorkbookId) return
    const normalized = nextLayout
    const store = useWorkbookStore.getState()
    store.setSaveStatus('Saving...')
    try {
      await api.patch(`/workbooks/${selectedWorkbookId}/sheets/${activeSheetId}/layout`, normalized, { feedback: false })
      const current = useWorkbookStore.getState()
      if (current.activeWorkbookId === selectedWorkbookId && !Object.keys(current.dirtyMutations).length) {
        current.setSaveStatus('Saved to Cloud')
      }
    } catch (layoutError) {
      useWorkbookStore.getState().setSaveStatus('Save failed')
      setError(errorMessage(layoutError, 'Could not save row and column sizes.'))
    }
  }, [activeSheetId, activeWorkbookId, canEdit, selectedWorkbookId])

  const saveLayout = useCallback((nextLayout) => {
    if (!canEdit || !activeSheetId || activeWorkbookId !== selectedWorkbookId) return
    const store = useWorkbookStore.getState()
    const beforeLayout = store.layout
    const normalized = {
      columnWidths: nextLayout.columnWidths || beforeLayout.columnWidths,
      rowHeights: nextLayout.rowHeights || beforeLayout.rowHeights,
    }
    store.executeCommand({
      label: 'Resize rows and columns',
      sheetId: activeSheetId,
      before: { cells: {}, styles: {}, layout: beforeLayout },
      after: { cells: {}, styles: {}, layout: normalized },
    })
    store.setLayout(normalized)
    void persistLayout(normalized)
  }, [activeSheetId, activeWorkbookId, canEdit, persistLayout, selectedWorkbookId])

  useEffect(() => {
    const handleHistoryShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || !['z', 'y'].includes(event.key.toLowerCase())) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable="true"]')) return
      const store = useWorkbookStore.getState()
      const isRedo = event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey)
      const command = isRedo
        ? store.redoStack[store.redoStack.length - 1]
        : store.undoStack[store.undoStack.length - 1]
      if (!command) return
      event.preventDefault()
      if (isRedo) store.redo()
      else store.undo()
      if (command.before.layout || command.after.layout) {
        void persistLayout(useWorkbookStore.getState().layout)
      }
    }
    window.addEventListener('keydown', handleHistoryShortcut)
    return () => window.removeEventListener('keydown', handleHistoryShortcut)
  }, [persistLayout])

  const activeSheet = useMemo(
    () => activeWorkbook?.sheets?.find((sheet) => sheet.sheetId === activeSheetId),
    [activeSheetId, activeWorkbook],
  )

  const getCell = useCallback((row, column) => {
    const cell = cells[`${activeSheetId}:${row}:${column}`]
    const value = cell?.v
    if (value === null || value === undefined) return null
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
    return String(value)
  }, [activeSheetId, cells])

  return (
    <main className="spreadsheet-workspace">
      <header className="spreadsheet-workspace-header">
        <div>
          <h1>Spreadsheet workspace</h1>
          <p>Create a personal spreadsheet, edit cells, and let changes autosave.</p>
        </div>
        <form className="spreadsheet-create-form" onSubmit={createWorkbook}>
          <input
            aria-label="New table name"
            placeholder="Table name"
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <button type="submit">Create table</button>
        </form>
      </header>

      <div className="spreadsheet-workbook-toolbar">
        <label>
          Workbook
          <select
            value={selectedWorkbookId}
            disabled={loadingList || workbooks.length === 0}
            onChange={(event) => void loadWorkbook(event.target.value)}
          >
            {workbooks.length === 0 && <option value="">No workbooks yet</option>}
            {workbooks.map((workbook) => (
              <option key={workbook._id} value={workbook._id}>{workbook.title}</option>
            ))}
          </select>
        </label>
        <span className="spreadsheet-save-status" role="status">{saveStatus}</span>
        {isLoadedWorkbook && activeWorkbook && (
          <span>
            {activeWorkbook.role === 'owner' ? 'Owner' : activeWorkbook.role === 'editor' ? 'Editor' : 'View only'}
          </span>
        )}
      </div>

      {error && <p className="spreadsheet-workspace-error" role="alert">{error}</p>}
      {loadingWorkbook ? (
        <p>Loading spreadsheet…</p>
      ) : isLoadedWorkbook && activeSheet ? (
        <section className="spreadsheet-workbook" aria-label={`${activeWorkbook.title} spreadsheet`}>
          <div className="spreadsheet-sheet-title">{activeSheet.name}</div>
          <VirtualSpreadsheetGrid
            columns={columns}
            getCell={getCell}
            onCellChange={(row, column, value) => commitCellChanges([{ row, column, value }])}
            onBulkCellChange={commitCellChanges}
            onActionError={setError}
            readOnly={!canEdit}
            rowCount={100000}
            columnCount={1000}
            initialColumnWidths={layout.columnWidths}
            initialRowHeights={layout.rowHeights}
            onDimensionsChange={canEdit ? saveLayout : undefined}
          />
        </section>
      ) : (
        <section className="spreadsheet-empty-state">
          <h2>{loadingList ? 'Loading your spreadsheets…' : 'No spreadsheet tables yet'}</h2>
          <p>Use “Create table” to start a personal workbook.</p>
        </section>
      )}
    </main>
  )
}

export default SpreadsheetWorkspace
