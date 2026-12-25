export type DataTableDensity = 'compact' | 'comfortable' | 'spacious'

export type DataTableFilter = {
  id: string
  value: string | number | boolean | Array<string | number>
  operator?: 'contains' | 'equals' | 'range' | 'multi'
  min?: number | string
  max?: number | string
  from?: string
  to?: string
}

export type DataTableSort = {
  id: string
  desc: boolean
}

export type DataTableRow = {
  _id?: string
  [key: string]: unknown
}

export type DataTableColumn = {
  id: string
  label: string
  type?: 'text' | 'number' | 'date' | 'boolean'
  pinned?: 'left' | 'right'
  aggregate?: 'sum' | 'avg' | 'count'
  editable?: boolean
  required?: boolean
  size?: number
  options?: Array<string | number>
}

export type DataTableProps = {
  rows: DataTableRow[]
  columns: DataTableColumn[]
  tableKey: string
  loading?: boolean
  error?: string
  onRetry?: () => void
  onUpdateCell?: (rowId: string, columnId: string, value: unknown) => Promise<void>
  onBulkDelete?: (rowIds: string[]) => Promise<void>
  onBulkUpdate?: (rowIds: string[], values: Record<string, unknown>) => Promise<void>
  getRowDetail?: (row: DataTableRow) => ReactNode
  canEdit?: boolean
  canBulkDelete?: boolean
  canBulkUpdate?: boolean
  onAddColumn?: () => void
  onAddRow?: () => void
  onRenameColumn?: (columnId: string, label: string) => Promise<void>
  onChangeColumnType?: (columnId: string, type: 'text' | 'number' | 'date' | 'boolean') => Promise<void>
  onChangeColumnRequired?: (columnId: string, required: boolean) => Promise<void>
  onDeleteColumn?: (columnId: string) => void
}
import type { ReactNode } from 'react'

