import { useState } from 'react'

export type RibbonTab = 'Home' | 'Insert' | 'Data' | 'View'

export type RibbonProps = {
  activeTab?: RibbonTab
  onActiveTabChange?: (tab: RibbonTab) => void
  onFormat: (format: string, value: unknown) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onFreeze: () => void
  onShowFormulas: () => void
  onGridlines: () => void
  zoom: number
  onZoom: (zoom: number) => void
  onChart: () => void
  onPivot: () => void
  onConditional: () => void
  onSortModal: () => void
  onFilterModal: () => void
  onValidation: () => void
  onTextColumns: () => void
  onDuplicates: () => void
  onFindReplace: () => void
  onGoalSeek: () => void
  onProtection: () => void
  onVersionHistory: () => void
  onFileImport: () => void
  onFileExport: () => void
}

export function RibbonToolbar(props: RibbonProps) {
  const [tab, setTab] = useState<RibbonTab>(props.activeTab || 'Home')
  const setActiveTab = (next: RibbonTab) => {
    setTab(next)
    props.onActiveTabChange?.(next)
  }

  const command = (title: string, action: () => void) => (
    <button type="button" title={title} onClick={action}>{title}</button>
  )

  return (
    <div className="excel-ribbon-shell">
      <div className="excel-ribbon-tabs" role="tablist">
        {(['Home', 'Insert', 'Data', 'View'] as RibbonTab[]).map((item) => (
          <button
            type="button"
            role="tab"
            aria-selected={tab === item}
            className={tab === item ? 'active' : ''}
            key={item}
            onClick={() => setActiveTab(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="excel-ribbon" role="toolbar" aria-label={`${tab} spreadsheet commands`}>
        {tab === 'Home' && (
          <>
            <button type="button" title="Undo" onClick={props.onUndo} disabled={!props.canUndo}>↶</button>
            <button type="button" title="Redo" onClick={props.onRedo} disabled={!props.canRedo}>↷</button>
            <select aria-label="Font family" onChange={(event) => props.onFormat('fontFamily', event.target.value)} defaultValue="Calibri">
              <option>Calibri</option><option>Arial</option><option>Georgia</option><option>Times New Roman</option><option>Courier New</option>
            </select>
            <select aria-label="Font size" onChange={(event) => props.onFormat('fontSize', Number(event.target.value))} defaultValue="11">
              {[9,10,11,12,14,16,18,24,32].map((size) => <option value={size} key={size}>{size}</option>)}
            </select>
            <button type="button" title="Bold" onClick={() => props.onFormat('bold', true)}><strong>B</strong></button>
            <button type="button" title="Italic" onClick={() => props.onFormat('italic', true)}><em>I</em></button>
            <button type="button" title="Underline" onClick={() => props.onFormat('underline', true)}><u>U</u></button>
            <button type="button" title="Strikethrough" onClick={() => props.onFormat('strike', true)}><s>S</s></button>
            <input type="color" title="Font color" onChange={(event) => props.onFormat('color', event.target.value)} />
            <input type="color" title="Fill color" onChange={(event) => props.onFormat('backgroundColor', event.target.value)} />
            <button type="button" title="Borders" onClick={() => props.onFormat('border', true)}>Border</button>
            <button type="button" title="Align left" onClick={() => props.onFormat('align', 'left')}>≡</button>
            <button type="button" title="Align center" onClick={() => props.onFormat('align', 'center')}>Align</button>
            <button type="button" title="Wrap text" onClick={() => props.onFormat('wrap', true)}>Wrap</button>
            <button type="button" title="Merge and center" onClick={() => props.onFormat('merge', true)}>Merge</button>
            <select aria-label="Number format" onChange={(event) => props.onFormat('numberFormat', event.target.value)}>
              <option value="general">General</option>
              <option value="number">Number</option>
              <option value="currency">Currency</option>
              <option value="accounting">Accounting</option>
              <option value="percent">Percent</option>
              <option value="scientific">Scientific</option>
              <option value="date">Date</option>
            </select>
            {command('Conditional', props.onConditional)}
          </>
        )}
        {tab === 'Insert' && (
          <>
            {command('Bar chart', props.onChart)}
            {command('Line chart', props.onChart)}
            {command('Area chart', props.onChart)}
            {command('Pie chart', props.onChart)}
            {command('Scatter chart', props.onChart)}
            {command('Combo chart', props.onChart)}
            {command('PivotTable', props.onPivot)}
          </>
        )}
        {tab === 'Data' && (
          <>
            {command('Sort', props.onSortModal)}
            {command('Filter', props.onFilterModal)}
            {command('Data validation', props.onValidation)}
            {command('Text to columns', props.onTextColumns)}
            {command('Remove duplicates', props.onDuplicates)}
            {command('Find & replace', props.onFindReplace)}
            {command('Goal seek', props.onGoalSeek)}
          </>
        )}
        {tab === 'View' && (
          <>
            {command('Freeze panes', props.onFreeze)}
            {command('Show formulas', props.onShowFormulas)}
            {command('Gridlines', props.onGridlines)}
            {command('Protect sheet', props.onProtection)}
            {command('Version history', props.onVersionHistory)}
            <label className="excel-ribbon-zoom">
              Zoom
              <input type="range" min="50" max="150" value={props.zoom} onChange={(event) => props.onZoom(Number(event.target.value))} />
              <span>{props.zoom}%</span>
            </label>
            {command('Import', props.onFileImport)}
            {command('Export', props.onFileExport)}
          </>
        )}
      </div>
    </div>
  )
}
