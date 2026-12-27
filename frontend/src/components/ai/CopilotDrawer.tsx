import { useMemo, useState } from 'react'
import api from '../../services/api'
import { executeCopilotActions, type CopilotExecutionContext } from './actionEngine'
import { extractCopilotContext, type GridContextInput } from './gridContext'
import type { CopilotAction, CopilotChatMessage, CopilotPayload } from './types'

const promptChips = [
  'Create a table',
  'Clean & Standardize Data',
  'Write Formula',
  'Summarize Insights',
  'Build Chart',
]

export function CopilotDrawer({
  open,
  onClose,
  workbookId,
  sheetName,
  selectedRange,
  headers,
  rows,
  executionContext,
}: {
  open: boolean
  onClose: () => void
  workbookId: string
  sheetName: string
  selectedRange: string
  headers: string[]
  rows: unknown[][]
  executionContext: CopilotExecutionContext
}) {
  const [messages, setMessages] = useState<CopilotChatMessage[]>([])
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const gridContext = useMemo(() => {
    const input: GridContextInput = { headers, rows, selectedRange, sheetName }
    return extractCopilotContext(input)
  }, [headers, rows, selectedRange, sheetName])

  const sendPrompt = async (text = prompt) => {
    const value = text.trim()
    if (!value || loading) return
    setPrompt('')
    setError('')
    const userMessage: CopilotChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: value,
      createdAt: Date.now(),
    }
    setMessages((current) => [...current, userMessage])
    setLoading(true)
    try {
      const { data } = await api.post('/ai/kimbi', {
        prompt: value,
        workbookId,
        context: gridContext,
      })
      const payload = data as CopilotPayload
      setMessages((current) => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: payload.message,
          payload,
          applied: false,
          createdAt: Date.now(),
        },
      ])
    } catch (requestError) {
      const message = (requestError as { response?: { data?: { message?: string } } }).response?.data?.message ||
        'Kimbi could not process the request.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  const applyMessage = async (messageId: string) => {
    const message = messages.find((item) => item.id === messageId)
    if (!message?.payload) return
    setError('')
    try {
      await executeCopilotActions(message.payload.actions, executionContext)
      setMessages((current) => current.map((item) =>
        item.id === messageId ? { ...item, applied: true } : item
      ))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to apply the spreadsheet actions.')
    }
  }

  const actionPreview = (action: CopilotAction) => {
    if (action.type === 'setRange') return `Write ${action.values?.length || 0} value row(s) in ${action.range || 'selected range'}`
    if (action.type === 'formulaFill') return `Fill formula ${action.formula || ''} across ${action.range || 'selected range'}`
    if (action.type === 'cleanData') return `Clean ${action.range || 'selected range'}: ${(action.operations || []).join(', ')}`
    if (action.type === 'conditionalFormat') return `Apply ${action.rule?.type || 'conditional'} formatting`
    if (action.type === 'chart') return `Create ${action.chartType || 'bar'} chart from ${action.range || 'selected range'}`
    if (action.type === 'pivot') return `Create pivot table from ${action.range || 'selected range'}`
    if (action.type === 'clearRange') return `Clear ${action.range || 'selected range'}`
    if (action.type === 'sort') return `Sort ${action.direction || 'ascending'}`
    if (action.type === 'addRow') return 'Insert a row'
    if (action.type === 'addColumn') return 'Insert a column'
    return 'Apply spreadsheet action'
  }

  return (
    <aside className={`excel-copilot-drawer${open ? ' open' : ''}`} aria-label="Kimbi spreadsheet assistant">
      <div className="excel-copilot-drawer-heading">
        <div>
          <strong>Kimbi Spreadsheet Assistant</strong>
        </div>
        <button type="button" onClick={onClose} aria-label="Collapse Kimbi">—</button>
      </div>
      <div className="excel-copilot-context">
        <span>{sheetName}</span>
        <strong>{gridContext.selectedRange}</strong>
        <small>{gridContext.headers.length} columns · {gridContext.sampleRows.length} sample rows</small>
      </div>
      <div className="excel-copilot-chips">
        {promptChips.map((chip) => (
          <button type="button" key={chip} onClick={() => void sendPrompt(chip)}>{chip}</button>
        ))}
      </div>
      <div className="excel-copilot-messages" aria-live="polite">
        {messages.length === 0 && (
          <p className="excel-copilot-empty">Ask Kimbi to create an editable table, analyze, clean, formula, chart, or summarize your sheet data.</p>
        )}
        {messages.map((message) => (
          <article className={`excel-copilot-message ${message.role}`} key={message.id}>
            <strong>{message.role === 'user' ? 'You' : 'Kimbi'}</strong>
            <p>{message.content}</p>
            {message.payload?.actions.length ? (
              <div className="excel-copilot-preview">
                <div className="excel-copilot-preview-heading">
                  <strong>Apply to sheet</strong>
                  <span>{message.payload.actions.length} action(s)</span>
                </div>
                <ul>
                  {message.payload.actions.map((action, index) => (
                    <li key={`${action.type}-${index}`}>{actionPreview(action)}</li>
                  ))}
                </ul>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={message.applied}
                  onClick={() => void applyMessage(message.id)}
                >
                  {message.applied ? 'Applied' : 'Apply to sheet'}
                </button>
              </div>
            ) : null}
          </article>
        ))}
        {loading && <div className="excel-copilot-loading">Thinking…</div>}
        {error && <p className="excel-copilot-error" role="alert">{error}</p>}
      </div>
      <form
        className="excel-copilot-input"
        onSubmit={(event) => {
          event.preventDefault()
          void sendPrompt()
        }}
      >
        <textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Ask about this spreadsheet..."
          rows={3}
        />
        <button className="btn btn-primary" type="submit" disabled={loading || !prompt.trim()}>
          Send
        </button>
      </form>
    </aside>
  )
}
