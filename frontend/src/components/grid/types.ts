export type GridAddress = { row: number; column: number }

export type GridRange = {
  start: GridAddress
  end: GridAddress
}

export type GridCell = {
  value: unknown
  formula?: string
  style?: Record<string, unknown>
  comment?: string
  validation?: unknown
}

export type GridColumn = {
  id: string
  label: string
  type: 'text' | 'number' | 'date' | 'boolean'
  width: number
  required?: boolean
}

export type PasteSpecialMode = 'all' | 'values' | 'formulas' | 'formats' | 'transpose'

export type ContextMenuAction =
  | 'insert-row'
  | 'delete-row'
  | 'insert-column'
  | 'delete-column'
  | 'clear'
  | 'sort-asc'
  | 'sort-desc'
  | 'filter'
  | 'comment'
  | 'validation'
