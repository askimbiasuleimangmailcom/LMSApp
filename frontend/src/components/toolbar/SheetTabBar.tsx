import { useState } from 'react'

export type SheetTab = {
  id: string
  name: string
  color: string
  hidden?: boolean
  protected?: boolean
}

export function SheetTabBar({
  sheets,
  activeSheetId,
  onActiveSheet,
  onAdd,
  onRename,
  onDuplicate,
  onHide,
  onColor,
  onReorder,
}: {
  sheets: SheetTab[]
  activeSheetId: string
  onActiveSheet: (id: string) => void
  onAdd: () => void
  onRename: (id: string, name: string) => void
  onDuplicate: (id: string) => void
  onHide: (id: string) => void
  onColor: (id: string, color: string) => void
  onReorder: (fromId: string, toId: string) => void
}) {
  const [menuId, setMenuId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  return (
    <div className="excel-sheet-tabs">
      <button type="button" className="excel-sheet-scroll" title="Scroll sheets left">‹</button>
      <button type="button" className="excel-sheet-add" title="Add sheet" onClick={onAdd}>+</button>
      <div className="excel-sheet-tab-list" role="tablist">
        {sheets.filter((sheet) => !sheet.hidden).map((sheet) => (
          <div
            key={sheet.id}
            className={`excel-sheet-tab${sheet.id === activeSheetId ? ' active' : ''}`}
            draggable
            onDragStart={(event) => event.dataTransfer.setData('text/sheet-id', sheet.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              const fromId = event.dataTransfer.getData('text/sheet-id')
              if (fromId && fromId !== sheet.id) onReorder(fromId, sheet.id)
            }}
            style={{ borderTopColor: sheet.color }}
          >
            {renamingId === sheet.id ? (
              <input
                autoFocus
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={() => {
                  if (draftName.trim()) onRename(sheet.id, draftName.trim())
                  setRenamingId(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') setRenamingId(null)
                }}
              />
            ) : (
              <button type="button" role="tab" aria-selected={sheet.id === activeSheetId} onDoubleClick={() => { setRenamingId(sheet.id); setDraftName(sheet.name) }} onClick={() => onActiveSheet(sheet.id)} onContextMenu={(event) => { event.preventDefault(); setMenuId(sheet.id) }}>
                {sheet.name}
              </button>
            )}
            {menuId === sheet.id && (
              <div className="excel-sheet-menu" role="menu">
                <button type="button" onClick={() => { setRenamingId(sheet.id); setDraftName(sheet.name); setMenuId(null) }}>Rename</button>
                <button type="button" onClick={() => { onDuplicate(sheet.id); setMenuId(null) }}>Duplicate</button>
                <button type="button" onClick={() => { onHide(sheet.id); setMenuId(null) }}>Hide</button>
                <label>Tab color<input type="color" defaultValue={sheet.color} onChange={(event) => onColor(sheet.id, event.target.value)} /></label>
              </div>
            )}
          </div>
        ))}
      </div>
      <button type="button" className="excel-sheet-scroll" title="Scroll sheets right">›</button>
    </div>
  )
}
