import { useEffect, useMemo, useRef, useState } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
  type RowSelectionState,
} from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, horizontalListSortingStrategy } from '@dnd-kit/sortable'
import { ChevronDown, ChevronLeft, ChevronRight, Columns3, Download, RotateCcw, Undo2, Redo2 } from 'lucide-react'
import { EditableCell, DraggableHeader } from './TableParts'
import { exportTableCsv, exportTableXlsx } from './exportTable'
import { useUrlTableState } from './useUrlTableState'
import { useTableHistory } from './useTableHistory'
import type { DataTableDensity, DataTableProps, DataTableRow } from './types'

const rowId = (row: DataTableRow) => typeof row._id === 'string' ? row._id : String(row.id || '')

export function DataTable({
  rows,
  columns,
  tableKey,
  loading = false,
  error,
  onRetry,
  onUpdateCell,
  onBulkDelete,
  onBulkUpdate,
  getRowDetail,
  canEdit = true,
  canBulkDelete = true,
  canBulkUpdate = true,
  onAddColumn,
  onAddRow,
  onRenameColumn,
  onChangeColumnType,
  onChangeColumnRequired,
  onDeleteColumn,
}: DataTableProps) {
  const { query, setQuery, filters, setFilters, sorting, setSorting, density, setDensity } =
    useUrlTableState(tableKey)
  const [debouncedQuery, setDebouncedQuery] = useState(query)
  const [columnOrder, setColumnOrder] = useState(columns.map((column) => column.id))
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({})
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
  const [expandedRow, setExpandedRow] = useState<string | null>(null)
  const [bulkUpdateColumn, setBulkUpdateColumn] = useState('')
  const [bulkUpdateValue, setBulkUpdateValue] = useState('')
  const history = useTableHistory<DataTableRow[]>(rows)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query), 250)
    return () => window.clearTimeout(timeout)
  }, [query])

  useEffect(() => {
    setColumnOrder((current) => {
      const ids = columns.map((column) => column.id)
      return current.filter((id) => ids.includes(id)).concat(ids.filter((id) => !current.includes(id)))
    })
  }, [columns])

  const filteredRows = useMemo(() => {
    let result = [...rows]
    if (debouncedQuery.trim()) {
      const needle = debouncedQuery.trim().toLowerCase()
      result = result.filter((row) => columns.some((column) => String(row[column.id] ?? '').toLowerCase().includes(needle)))
    }
    for (const filter of filters) {
      result = result.filter((row) => {
        const value = row[filter.id]
        if (filter.operator === 'range' || filter.min !== undefined || filter.max !== undefined) {
          const number = Number(value)
          const min = filter.min === '' || filter.min === undefined ? -Infinity : Number(filter.min)
          const max = filter.max === '' || filter.max === undefined ? Infinity : Number(filter.max)
          return Number.isFinite(number) && number >= min && number <= max
        }
        if (filter.operator === 'multi' || Array.isArray(filter.value)) {
          const selected = Array.isArray(filter.value) ? filter.value : []
          return selected.length === 0 || selected.some((item) => String(item) === String(value))
        }
        if (typeof filter.value === 'string' && filter.value) {
          return String(value ?? '').toLowerCase().includes(filter.value.toLowerCase())
        }
        return true
      })
    }
    return result
  }, [rows, columns, debouncedQuery, filters])

  useEffect(() => {
    if (!history.value || history.value === rows) return
  }, [history, rows])

  const tableColumns = useMemo<ColumnDef<DataTableRow>[]>(
    () => [
      {
        id: '_select',
        header: ({ table }) => (
          <input
            type="checkbox"
            checked={table.getIsAllRowsSelected()}
            ref={(node) => { if (node) node.indeterminate = table.getIsSomeRowsSelected() }}
            onChange={table.getToggleAllRowsSelectedHandler()}
            aria-label="Select all rows"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            aria-label="Select row"
          />
        ),
        enableSorting: false,
        enableColumnFilter: false,
        size: 44,
      },
      ...columns.map((column): ColumnDef<DataTableRow> => ({
        id: column.id,
        accessorKey: column.id,
        header: () => (
          <div className="data-table-column-header">
            <DraggableHeader id={column.id} label={column.label} disabled={Boolean(column.pinned)} />
            {onRenameColumn && (
              <input
                className="data-table-column-name"
                defaultValue={column.label}
                aria-label={`Rename ${column.label}`}
                onBlur={(event) => {
                  const label = event.target.value.trim()
                  if (label && label !== column.label) void onRenameColumn(column.id, label)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') event.currentTarget.value = column.label
                }}
              />
            )}
            {onChangeColumnType && (
              <select
                className="data-table-column-type"
                value={column.type || 'text'}
                aria-label={`${column.label} column type`}
                onChange={(event) => void onChangeColumnType(
                  column.id,
                  event.target.value as 'text' | 'number' | 'date' | 'boolean'
                )}
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="boolean">Yes / No</option>
              </select>
            )}
            {onChangeColumnRequired && (
              <label className="data-table-required">
                <input
                  type="checkbox"
                  checked={Boolean(column.required)}
                  onChange={(event) => void onChangeColumnRequired(column.id, event.target.checked)}
                />
                Required
              </label>
            )}
            {onDeleteColumn && (
              <button
                className="data-table-column-delete"
                type="button"
                title={`Delete ${column.label}`}
                aria-label={`Delete ${column.label}`}
                onClick={() => onDeleteColumn(column.id)}
              >
                ×
              </button>
            )}
          </div>
        ),
        enableSorting: true,
        enableHiding: true,
        size: column.size || 160,
        cell: ({ row, getValue }) => {
          if (column.editable && canEdit && onUpdateCell) {
            return (
              <EditableCell
                value={getValue()}
                column={column}
                onSave={async (value) => onUpdateCell(rowId(row.original), column.id, value)}
              />
            )
          }
          if (column.type === 'boolean') return <span className={`data-table-status ${getValue() ? 'is-active' : 'is-inactive'}`}>{getValue() ? 'Yes' : 'No'}</span>
          if (column.type === 'number') return <span className="tabular-nums">{String(getValue() ?? '')}</span>
          return <span>{String(getValue() ?? '')}</span>
        },
      })),
      {
        id: '_detail',
        header: '',
        enableSorting: false,
        enableHiding: false,
        size: 44,
        cell: ({ row }) => getRowDetail ? (
          <button
            className="data-table-icon-button"
            type="button"
            aria-label={expandedRow === rowId(row.original) ? 'Close details' : 'Open details'}
            onClick={() => setExpandedRow(expandedRow === rowId(row.original) ? null : rowId(row.original))}
          >
            {expandedRow === rowId(row.original) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </button>
        ) : null,
      },
    ],
    [columns, canEdit, onUpdateCell, getRowDetail, expandedRow, onRenameColumn, onChangeColumnType, onChangeColumnRequired, onDeleteColumn]
  )

  const table = useReactTable({
    data: history.value,
    columns: tableColumns,
    state: {
      sorting: sorting as SortingState,
      columnVisibility,
      columnOrder,
      rowSelection,
    },
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting as SortingState) : updater
      setSorting(next.map((item) => ({ id: item.id, desc: item.desc })))
    },
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableMultiSort: true,
    enableRowSelection: true,
    getRowId: (row) => rowId(row),
  })

  useEffect(() => {
    history.reset(rows)
  }, [rows])

  const visibleRows = table.getRowModel().rows
  // Expanded detail rows break fixed-size virtualization assumptions, so virtualized
  // rendering remains usable while detail expansion is rendered as a normal table row.
  const rowVirtualizer = useVirtualizer({
    count: visibleRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => density === 'compact' ? 36 : density === 'spacious' ? 56 : 44,
    overscan: 8,
  })

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setColumnOrder((current) => {
      const oldIndex = current.indexOf(String(active.id))
      const newIndex = current.indexOf(String(over.id))
      if (oldIndex < 0 || newIndex < 0) return current
      return arrayMove(current, oldIndex, newIndex)
    })
  }

  const selectedIds = table.getSelectedRowModel().rows.map((row) => rowId(row.original))
  const visibleColumns = table.getVisibleFlatColumns()
  const exportColumns = columns.filter((column) =>
    visibleColumns.some((visible) => visible.id === column.id)
  )

  const clearFilters = () => {
    setQuery('')
    setFilters([])
  }

  const saveView = () => {
    const name = window.prompt('Saved view name')
    if (!name?.trim()) return
    try {
      const saved = JSON.parse(localStorage.getItem(`data-table-view:${tableKey}`) || '{}') as Record<string, unknown>
      saved[name.trim()] = { query, filters, sorting, density, columnVisibility, columnOrder }
      localStorage.setItem(`data-table-view:${tableKey}`, JSON.stringify(saved))
    } catch {
      window.alert('Unable to save this table view.')
    }
  }

  const applySavedView = (name: string) => {
    try {
      const saved = JSON.parse(localStorage.getItem(`data-table-view:${tableKey}`) || '{}') as Record<string, {
        query?: string
        filters?: typeof filters
        sorting?: typeof sorting
        density?: DataTableDensity
        columnVisibility?: VisibilityState
        columnOrder?: string[]
      }>
      const view = saved[name]
      if (!view) return
      setQuery(view.query || '')
      setFilters(view.filters || [])
      setSorting(view.sorting || [])
      setDensity(view.density || 'comfortable')
      setColumnVisibility(view.columnVisibility || {})
      if (view.columnOrder) setColumnOrder(view.columnOrder)
    } catch {
      window.alert('Unable to load this saved view.')
    }
  }

  const savedViewNames = (() => {
    try {
      return Object.keys(JSON.parse(localStorage.getItem(`data-table-view:${tableKey}`) || '{}') as Record<string, unknown>)
    } catch {
      return []
    }
  })()

  const addFilter = (columnId: string) => {
    if (!filters.some((filter) => filter.id === columnId)) {
      setFilters((current) => [...current, { id: columnId, value: '' }])
    }
  }

  const updateFilter = (columnId: string, patch: Partial<{ value: string; min: string; max: string; from: string; to: string }>) => {
    setFilters((current) => current.map((filter) => filter.id === columnId ? { ...filter, ...patch } : filter))
  }

  return (
    <div className="data-table">
      <div className="data-table-toolbar">
        {onAddRow && <button className="btn btn-primary" type="button" onClick={onAddRow}>+ Add row</button>}
        {onAddColumn && <button className="btn btn-secondary" type="button" onClick={onAddColumn}>+ Add column</button>}
        <label className="field data-table-search">
          <span>Search</span>
          <input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search all visible fields" />
        </label>
        <label className="field">
          <span>Density</span>
          <select className="select" value={density} onChange={(event) => setDensity(event.target.value as DataTableDensity)}>
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
            <option value="spacious">Spacious</option>
          </select>
        </label>
        <button className="btn btn-secondary" type="button" onClick={history.undo} disabled={!history.canUndo}><Undo2 size={16} /> Undo</button>
        <button className="btn btn-secondary" type="button" onClick={history.redo} disabled={!history.canRedo}><Redo2 size={16} /> Redo</button>
        <button className="btn btn-secondary" type="button" onClick={saveView}><Columns3 size={16} /> Save view</button>
        {savedViewNames.map((name) => (
          <button className="btn btn-secondary" type="button" key={name} onClick={() => applySavedView(name)}>{name}</button>
        ))}
        <button className="btn btn-secondary" type="button" onClick={() => exportTableCsv(filteredRows, exportColumns, tableKey)}><Download size={16} /> CSV</button>
        <button className="btn btn-secondary" type="button" onClick={() => exportTableXlsx(filteredRows, exportColumns, tableKey)}><Download size={16} /> XLSX</button>
      </div>

      {columns.length > 0 && (
        <div className="data-table-filter-row">
          {columns.map((column) => (
            <button
              className="data-table-filter-button"
              type="button"
              key={column.id}
              onClick={() => addFilter(column.id)}
              title={`Filter ${column.label}`}
            >
              {column.label}
            </button>
          ))}
          {filters.map((filter) => {
            const column = columns.find((item) => item.id === filter.id)
            if (!column) return null
            return (
              <span className="data-table-filter" key={filter.id}>
                <strong>{column.label}</strong>
                {column.type === 'number' ? (
                  <>
                    <input className="input" type="number" aria-label={`${column.label} minimum`} value={String(filter.min ?? '')} onChange={(event) => updateFilter(filter.id, { min: event.target.value })} placeholder="Min" />
                    <input className="input" type="number" aria-label={`${column.label} maximum`} value={String(filter.max ?? '')} onChange={(event) => updateFilter(filter.id, { max: event.target.value })} placeholder="Max" />
                  </>
                ) : column.type === 'date' ? (
                  <>
                    <input className="input" type="date" aria-label={`${column.label} from`} value={String(filter.from ?? '')} onChange={(event) => updateFilter(filter.id, { from: event.target.value })} />
                    <input className="input" type="date" aria-label={`${column.label} to`} value={String(filter.to ?? '')} onChange={(event) => updateFilter(filter.id, { to: event.target.value })} />
                  </>
                ) : (
                  <input className="input" value={typeof filter.value === 'string' ? filter.value : ''} onChange={(event) => updateFilter(filter.id, { value: event.target.value })} placeholder="Filter" />
                )}
                <button type="button" onClick={() => setFilters((current) => current.filter((item) => item.id !== filter.id))} aria-label={`Clear ${column.label} filter`}>×</button>
              </span>
            )
          })}
          {(query || filters.length > 0) && <button className="text-button" type="button" onClick={clearFilters}><RotateCcw size={14} /> Clear filters</button>}
        </div>
      )}

      {selectedIds.length > 0 && (
        <div className="data-table-bulk-bar" role="toolbar" aria-label="Bulk actions">
          <strong>{selectedIds.length} selected</strong>
          {canBulkUpdate && (
            <>
              <select className="select" value={bulkUpdateColumn} onChange={(event) => setBulkUpdateColumn(event.target.value)}>
                <option value="">Select column</option>
                {columns.filter((column) => column.editable).map((column) => <option value={column.id} key={column.id}>{column.label}</option>)}
              </select>
              <input className="input" value={bulkUpdateValue} onChange={(event) => setBulkUpdateValue(event.target.value)} placeholder="New value" />
              <button
                className="btn btn-secondary"
                type="button"
                disabled={!bulkUpdateColumn || !onBulkUpdate}
                onClick={() => void onBulkUpdate?.(selectedIds, { [bulkUpdateColumn]: bulkUpdateValue })}
              >
                Update
              </button>
            </>
          )}
          {canBulkDelete && (
            <button className="btn btn-danger" type="button" disabled={!onBulkDelete} onClick={() => void onBulkDelete?.(selectedIds)}>
              Delete
            </button>
          )}
        </div>
      )}

      {error ? (
        <div className="empty-state">
          <p>{error}</p>
          {onRetry && <button className="btn btn-secondary" type="button" onClick={onRetry}>Retry</button>}
        </div>
      ) : loading ? (
        <div className="data-table-skeleton" aria-label="Loading table">
          {Array.from({ length: 8 }).map((_, index) => <span key={index} />)}
        </div>
      ) : (
        <div ref={scrollRef} className={`data-table-scroll density-${density}`}>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <table className="school-table data-table-grid">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    <SortableContext items={columnOrder} strategy={horizontalListSortingStrategy}>
                      {headerGroup.headers.map((header) => (
                        <th
                          key={header.id}
                          style={{ width: header.getSize(), minWidth: header.getSize() }}
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                          {header.column.getIsSorted() && <span aria-label="Sorted"> {header.column.getIsSorted() === 'asc' ? '↑' : '↓'}</span>}
                        </th>
                      ))}
                    </SortableContext>
                  </tr>
                ))}
              </thead>
              <tbody>
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const row = visibleRows[virtualRow.index]
                  if (!row) return null
                  const key = rowId(row.original)
                  return (
                    <>
                      <tr
                        key={row.id}
                        style={{ height: virtualRow.size }}
                        className={row.getIsSelected() ? 'is-selected' : undefined}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                      </tr>
                      {expandedRow === key && getRowDetail && (
                        <tr key={`${row.id}-detail`} className="data-table-detail-row">
                          <td colSpan={row.getVisibleCells().length}>{getRowDetail(row.original)}</td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  {table.getVisibleFlatColumns().map((visibleColumn) => {
                    const column = columns.find((item) => item.id === visibleColumn.id)
                    if (!column) return <td key={visibleColumn.id} />
                    if (column.aggregate === 'sum' || column.aggregate === 'avg') {
                      const values = filteredRows
                        .map((row) => row[column.id])
                        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
                      const sum = values.reduce((total, value) => total + value, 0)
                      const value = column.aggregate === 'avg' && values.length ? sum / values.length : sum
                      return <td key={visibleColumn.id}><strong>{column.aggregate}: </strong><span className="tabular-nums">{value}</span></td>
                    }
                    if (column.aggregate === 'count') {
                      return <td key={visibleColumn.id}><strong>count: </strong>{filteredRows.length}</td>
                    }
                    return <td key={visibleColumn.id} />
                  })}
                </tr>
              </tfoot>
            </table>
          </DndContext>
          {visibleRows.length === 0 && (
            <div className="empty-state">No matching rows.<button className="text-button" type="button" onClick={clearFilters}>Clear filters</button></div>
          )}
        </div>
      )}
    </div>
  )
}
