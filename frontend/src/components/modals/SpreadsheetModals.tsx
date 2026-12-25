import { useState } from 'react'
import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import { Bar, BarChart, Line, LineChart, Area, AreaChart, Pie, PieChart, Scatter, ScatterChart, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts'

export type ModalProps = {
  open: boolean
  onClose: () => void
}

export function ChartBuilderModal({ open, onClose, data }: ModalProps & { data: Record<string, unknown>[] }) {
  const [chartType, setChartType] = useState<'bar' | 'line' | 'area' | 'pie' | 'scatter'>('bar')
  if (!open) return null
  const keys = Object.keys(data[0] || {})
  const xKey = keys[0] || 'name'
  const yKey = keys.find((key) => typeof data[0]?.[key] === 'number') || keys[1] || xKey
  const chart = chartType === 'pie'
    ? <PieChart><Pie data={data} dataKey={yKey} nameKey={xKey} fill="#217346" /></PieChart>
    : chartType === 'line'
      ? <LineChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey={xKey} /><YAxis /><Tooltip /><Legend /><Line type="monotone" dataKey={yKey} stroke="#217346" /></LineChart>
      : chartType === 'area'
        ? <AreaChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey={xKey} /><YAxis /><Tooltip /><Area type="monotone" dataKey={yKey} fill="#217346" stroke="#217346" /></AreaChart>
        : chartType === 'scatter'
          ? <ScatterChart><CartesianGrid /><XAxis dataKey={xKey} /><YAxis /><Tooltip /><Scatter data={data} fill="#217346" /></ScatterChart>
          : <BarChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey={xKey} /><YAxis /><Tooltip /><Legend /><Bar dataKey={yKey} fill="#217346" /></BarChart>
  return (
    <div className="excel-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="excel-modal excel-analysis-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="excel-modal-heading"><div><h3>Chart Builder</h3><p>Live preview bound to sheet data.</p></div><button type="button" onClick={onClose}>×</button></div>
        <div className="excel-chart-controls">
          {(['bar','line','area','pie','scatter'] as const).map((type) => <button type="button" className={chartType === type ? 'active' : ''} key={type} onClick={() => setChartType(type)}>{type}</button>)}
        </div>
        <div className="excel-chart-preview"><ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer></div>
      </div>
    </div>
  )
}

export function PivotBuilderModal({ open, onClose, columns }: ModalProps & { columns: string[] }) {
  const [rows, setRows] = useState<string[]>([])
  const [values, setValues] = useState<string[]>([])
  const [aggregation, setAggregation] = useState('sum')
  const [filters, setFilters] = useState<string[]>([])
  if (!open) return null
  const toggle = (list: string[], value: string, setter: (value: string[]) => void) =>
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value])
  return (
    <div className="excel-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="excel-modal excel-pivot-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="excel-modal-heading"><div><h3>Pivot Table Builder</h3><p>Drag columns into the analysis areas.</p></div><button type="button" onClick={onClose}>×</button></div>
        <div className="excel-pivot-layout">
          <div className="excel-pivot-fields"><strong>Fields</strong>{columns.map((column) => <button type="button" key={column} onClick={() => toggle(rows, column, setRows)}>{column}</button>)}</div>
          <div className="excel-pivot-zones">
            <label>Rows<select multiple value={rows} onChange={(event) => setRows(Array.from(event.currentTarget.selectedOptions).map((item) => item.value))}>{columns.map((column) => <option key={column}>{column}</option>)}</select></label>
            <label>Values<select multiple value={values} onChange={(event) => setValues(Array.from(event.currentTarget.selectedOptions).map((item) => item.value))}>{columns.map((column) => <option key={column}>{column}</option>)}</select></label>
            <label>Filters<select multiple value={filters} onChange={(event) => setFilters(Array.from(event.currentTarget.selectedOptions).map((item) => item.value))}>{columns.map((column) => <option key={column}>{column}</option>)}</select></label>
            <label>Aggregation<select value={aggregation} onChange={(event) => setAggregation(event.target.value)}><option value="sum">Sum</option><option value="count">Count</option><option value="avg">Average</option><option value="min">Minimum</option><option value="max">Maximum</option></select></label>
          </div>
        </div>
        <button className="btn btn-primary" type="button" onClick={onClose}>Build Pivot</button>
      </div>
    </div>
  )
}

export function DataToolsModal({
  open,
  onClose,
  mode,
  onApply,
}: ModalProps & {
  mode: 'sort' | 'filter' | 'validation' | 'text-columns' | 'duplicates' | 'goal-seek'
  onApply: (payload: Record<string, unknown>) => void
}) {
  const [primary, setPrimary] = useState('')
  const [secondary, setSecondary] = useState('')
  const [direction, setDirection] = useState('asc')
  const [condition, setCondition] = useState('contains')
  if (!open) return null
  const title = {
    sort: 'Multi-level Sort',
    filter: 'Column Filter',
    validation: 'Data Validation',
    'text-columns': 'Text to Columns',
    duplicates: 'Remove Duplicates',
    'goal-seek': 'Goal Seek',
  }[mode]
  return (
    <div className="excel-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="excel-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="excel-modal-heading"><div><h3>{title}</h3><p>Configure the selected range.</p></div><button type="button" onClick={onClose}>×</button></div>
        {mode === 'sort' && (
          <div className="excel-modal-grid">
            <label>Primary column<input className="input" value={primary} onChange={(event) => setPrimary(event.target.value)} /></label>
            <label>Direction<select className="select" value={direction} onChange={(event) => setDirection(event.target.value)}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
            <label>Then by<input className="input" value={secondary} onChange={(event) => setSecondary(event.target.value)} /></label>
          </div>
        )}
        {mode === 'filter' && (
          <div className="excel-modal-grid">
            <label>Condition<select className="select" value={condition} onChange={(event) => setCondition(event.target.value)}><option value="contains">Text contains</option><option value="equals">Equals</option><option value="starts">Starts with</option><option value="greater">Greater than</option><option value="less">Less than</option></select></label>
            <label>Value<input className="input" value={primary} onChange={(event) => setPrimary(event.target.value)} /></label>
          </div>
        )}
        {mode === 'validation' && (
          <div className="excel-modal-grid">
            <label>Validation type<select className="select" value={condition} onChange={(event) => setCondition(event.target.value)}><option value="list">Dropdown list</option><option value="number">Whole number range</option><option value="date">Date range</option><option value="custom">Custom formula</option></select></label>
            <label>List/range/formula<input className="input" value={primary} onChange={(event) => setPrimary(event.target.value)} /></label>
          </div>
        )}
        {mode === 'text-columns' && <label>Delimiter<select className="select" value={condition} onChange={(event) => setCondition(event.target.value)}><option value="tab">Tab</option><option value="comma">Comma</option><option value="semicolon">Semicolon</option><option value="space">Space</option></select></label>}
        {mode === 'duplicates' && <p>Remove duplicate rows in the selected range.</p>}
        {mode === 'goal-seek' && (
          <div className="excel-modal-grid">
            <label>Set target cell<input className="input" value={primary} onChange={(event) => setPrimary(event.target.value)} /></label>
            <label>Target value<input className="input" value={secondary} onChange={(event) => setSecondary(event.target.value)} /></label>
          </div>
        )}
        <div className="excel-modal-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="button" onClick={() => onApply({ primary, secondary, direction, condition })}>Apply</button>
        </div>
      </div>
    </div>
  )
}

export function ConditionalFormattingModal({ open, onClose, onApply }: ModalProps & { onApply: (rule: Record<string, unknown>) => void }) {
  const [type, setType] = useState('color-scale')
  const [formula, setFormula] = useState('')
  const [minimum, setMinimum] = useState('#dbeafe')
  const [maximum, setMaximum] = useState('#217346')
  if (!open) return null
  return (
    <div className="excel-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="excel-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="excel-modal-heading"><div><h3>Conditional Formatting</h3><p>Apply visual rules to the selected range.</p></div><button type="button" onClick={onClose}>×</button></div>
        <label>Rule type<select className="select" value={type} onChange={(event) => setType(event.target.value)}><option value="color-scale">Color scale</option><option value="data-bar">Data bar</option><option value="icon-set">Icon set</option><option value="formula">Custom formula</option></select></label>
        {type === 'formula' && <label>Formula<input className="input" value={formula} onChange={(event) => setFormula(event.target.value)} placeholder="=A1>100" /></label>}
        {(type === 'color-scale' || type === 'data-bar') && <div className="excel-modal-grid"><label>Minimum<input type="color" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label><label>Maximum<input type="color" value={maximum} onChange={(event) => setMaximum(event.target.value)} /></label></div>}
        <div className="excel-modal-actions"><button className="btn btn-secondary" type="button" onClick={onClose}>Cancel</button><button className="btn btn-primary" type="button" onClick={() => onApply({ type, formula, minimum, maximum })}>Apply rule</button></div>
      </div>
    </div>
  )
}

export function ProtectionModal({ open, onClose, onApply }: ModalProps & { onApply: (payload: { protected: boolean; password: string }) => void }) {
  const [password, setPassword] = useState('')
  if (!open) return null
  return (
    <div className="excel-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="excel-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="excel-modal-heading"><div><h3>Protect Sheet</h3><p>Lock editing while preserving view access.</p></div><button type="button" onClick={onClose}>×</button></div>
        <label>Password<input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <div className="excel-modal-actions"><button className="btn btn-secondary" type="button" onClick={() => onApply({ protected: false, password: '' })}>Unprotect</button><button className="btn btn-primary" type="button" onClick={() => onApply({ protected: true, password })}>Protect</button></div>
      </div>
    </div>
  )
}

export function FileModal({
  open,
  onClose,
  sheetName,
  onImport,
  onExport,
}: ModalProps & {
  sheetName: string
  onImport: (payload: { sheets: XLSX.WorkBook; filename: string }) => void
  onExport: (format: 'xlsx' | 'csv' | 'json') => void
}) {
  const [format, setFormat] = useState<'xlsx' | 'csv' | 'json'>('xlsx')
  if (!open) return null
  const importFile = async (file: File) => {
    const buffer = await file.arrayBuffer()
    if (/\.json$/i.test(file.name)) {
      const json = JSON.parse(new TextDecoder().decode(buffer))
      const workbook = XLSX.utils.book_new()
      const rows = Array.isArray(json) ? json : (Array.isArray(json.rows) ? json.rows : [])
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), sheetName.slice(0, 31))
      onImport({ sheets: workbook, filename: file.name })
    } else if (/\.csv$/i.test(file.name)) {
      const text = new TextDecoder().decode(buffer)
      const parsed = Papa.parse<Record<string, unknown>>(text, { header: true, skipEmptyLines: true })
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(parsed.data), sheetName.slice(0, 31))
      onImport({ sheets: workbook, filename: file.name })
    } else {
      onImport({ sheets: XLSX.read(buffer, { type: 'array', cellFormula: true }), filename: file.name })
    }
  }
  return (
    <div className="excel-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="excel-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="excel-modal-heading"><div><h3>File</h3><p>Import or export spreadsheet data.</p></div><button type="button" onClick={onClose}>×</button></div>
        <label className="field"><span>Import .xlsx, .csv, or .json</span><input className="input" type="file" accept=".xlsx,.csv,.json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file) }} /></label>
        <label>Export format<select className="select" value={format} onChange={(event) => setFormat(event.target.value as 'xlsx' | 'csv' | 'json')}><option value="xlsx">Excel workbook (.xlsx)</option><option value="csv">CSV (.csv)</option><option value="json">JSON (.json)</option></select></label>
        <div className="excel-modal-actions"><button className="btn btn-secondary" type="button" onClick={onClose}>Cancel</button><button className="btn btn-primary" type="button" onClick={() => onExport(format)}>Export</button></div>
      </div>
    </div>
  )
}
