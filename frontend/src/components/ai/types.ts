export type CopilotActionType =
  | 'setRange'
  | 'clearRange'
  | 'formulaFill'
  | 'cleanData'
  | 'conditionalFormat'
  | 'chart'
  | 'pivot'
  | 'sort'
  | 'addRow'
  | 'addColumn'

export type CopilotAction = {
  type: CopilotActionType
  range?: string
  values?: unknown[][]
  formula?: string
  operations?: Array<'trim' | 'titleCase' | 'upperCase' | 'lowerCase' | 'dateFormat' | 'removeDuplicates'>
  rule?: {
    type: 'greaterThan' | 'lessThan' | 'equal' | 'textContains' | 'duplicate'
    value?: unknown
    style?: Record<string, unknown>
  }
  chartType?: 'bar' | 'line' | 'area' | 'pie' | 'scatter' | 'combo'
  title?: string
  pivot?: {
    rows: string[]
    columns: string[]
    values: Array<{ column: string; aggregation: 'sum' | 'count' | 'avg' | 'min' | 'max' }>
    filters: string[]
  }
  column?: number
  direction?: 'asc' | 'desc'
}

export type CopilotPayload = {
  message: string
  actions: CopilotAction[]
}

export type CopilotContext = {
  headers: string[]
  inferredTypes: Array<'text' | 'number' | 'date' | 'boolean'>
  selectedRange: string
  sampleRows: unknown[][]
  sheetName: string
}

export type CopilotChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  payload?: CopilotPayload
  applied?: boolean
  createdAt: number
}
