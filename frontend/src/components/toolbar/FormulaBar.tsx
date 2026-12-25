import { useEffect, useRef, useState } from 'react'

export type FormulaFunction = {
  name: string
  syntax: string
  description: string
  arguments: string[]
}

const functions: FormulaFunction[] = [
  { name: 'SUM', syntax: 'SUM(number1,[number2],...)', description: 'Adds values', arguments: ['number1', 'number2'] },
  { name: 'AVERAGE', syntax: 'AVERAGE(number1,[number2],...)', description: 'Calculates the mean', arguments: ['number1', 'number2'] },
  { name: 'IF', syntax: 'IF(logical_test,value_if_true,value_if_false)', description: 'Returns a value by condition', arguments: ['logical_test', 'value_if_true', 'value_if_false'] },
  { name: 'IFS', syntax: 'IFS(condition1,value1,[condition2,value2],...)', description: 'Checks multiple conditions', arguments: ['condition', 'value'] },
  { name: 'XLOOKUP', syntax: 'XLOOKUP(lookup_value,lookup_array,return_array)', description: 'Modern exact or approximate lookup', arguments: ['lookup_value', 'lookup_array', 'return_array'] },
  { name: 'INDEX', syntax: 'INDEX(array,row_num,[column_num])', description: 'Returns a value at a position', arguments: ['array', 'row_num', 'column_num'] },
  { name: 'MATCH', syntax: 'MATCH(lookup_value,lookup_array,[match_type])', description: 'Returns a matched position', arguments: ['lookup_value', 'lookup_array', 'match_type'] },
  { name: 'FILTER', syntax: 'FILTER(array,include,[if_empty])', description: 'Filters a dynamic array', arguments: ['array', 'include', 'if_empty'] },
  { name: 'SORT', syntax: 'SORT(array,[sort_index],[sort_order])', description: 'Sorts a dynamic array', arguments: ['array', 'sort_index', 'sort_order'] },
  { name: 'UNIQUE', syntax: 'UNIQUE(array,[by_col],[exactly_once])', description: 'Returns unique values', arguments: ['array', 'by_col', 'exactly_once'] },
]

export function FormulaBar({
  address,
  value,
  disabled,
  namedRanges,
  onAddressChange,
  onNamedRange,
  onValueChange,
  onCommit,
}: {
  address: string
  value: string
  disabled?: boolean
  namedRanges: Record<string, string>
  onAddressChange: (address: string) => void
  onNamedRange: (name: string, range: string) => void
  onValueChange: (value: string) => void
  onCommit: () => void
}) {
  const [nameValue, setNameValue] = useState(address)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<FormulaFunction | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => setNameValue(address), [address])

  const jump = () => {
    const text = nameValue.trim()
    if (/^[A-Z]+\d+$/i.test(text)) onAddressChange(text.toUpperCase())
    else if (namedRanges[text]) onAddressChange(namedRanges[text])
  }

  const createName = () => {
    const text = nameValue.trim()
    if (/^[A-Z_][A-Z0-9_]*$/i.test(text) && text !== address) {
      onNamedRange(text, address)
    }
  }

  const filtered = functions.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase()) ||
    item.description.toLowerCase().includes(search.toLowerCase())
  )

  const insertFunction = (item: FormulaFunction) => {
    onValueChange(`=${item.name}(`)
    setWizardOpen(false)
    inputRef.current?.focus()
  }

  return (
    <>
      <div className="excel-formula-bar">
        <input
          className="excel-name-box"
          value={nameValue}
          aria-label="Name box"
          onChange={(event) => setNameValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') jump()
          }}
          onBlur={createName}
        />
        <button type="button" className="excel-fx" title="Insert function" onClick={() => setWizardOpen(true)}>fx</button>
        <input
          ref={inputRef}
          className={`excel-formula-input${value.startsWith('=') ? ' has-formula' : ''}`}
          value={value}
          disabled={disabled}
          aria-label={`Formula or value for ${address}`}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onCommit()
            }
            if (event.key === 'Escape') event.currentTarget.blur()
          }}
        />
      </div>
      {wizardOpen && (
        <div className="excel-modal-backdrop" role="presentation" onMouseDown={() => setWizardOpen(false)}>
          <div className="excel-modal excel-function-wizard" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <div className="excel-modal-heading">
              <div><h3>Insert Function</h3><p>Search functions and view argument hints.</p></div>
              <button type="button" onClick={() => setWizardOpen(false)}>×</button>
            </div>
            <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search functions" />
            <div className="excel-function-layout">
              <div className="excel-function-list">
                {filtered.map((item) => (
                  <button type="button" className={selected?.name === item.name ? 'active' : ''} key={item.name} onClick={() => setSelected(item)}>
                    <strong>{item.name}</strong><span>{item.description}</span>
                  </button>
                ))}
              </div>
              <div className="excel-function-details">
                {selected ? (
                  <>
                    <strong>{selected.syntax}</strong>
                    <p>{selected.description}</p>
                    <ol>{selected.arguments.map((argument) => <li key={argument}>{argument}</li>)}</ol>
                    <button className="btn btn-primary" type="button" onClick={() => insertFunction(selected)}>Insert</button>
                  </>
                ) : <p>Select a function.</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
