import { useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { DataTableColumn } from './types'

export function EditableCell({
  value,
  column,
  onSave,
}: {
  value: unknown
  column: DataTableColumn
  onSave: (value: unknown) => Promise<void>
}) {
  const [draft, setDraft] = useState(value ?? '')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const next = column.type === 'number'
        ? (draft === '' ? null : Number(draft))
        : column.type === 'boolean'
          ? Boolean(draft)
          : draft
      await onSave(next)
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const cancel = () => {
    setDraft(value ?? '')
    setEditing(false)
  }

  if (!editing) {
    return (
      <button className="data-table-cell-button" type="button" onClick={() => setEditing(true)}>
        {column.type === 'boolean' ? (value ? 'Yes' : 'No') : String(value ?? '')}
      </button>
    )
  }

  if (column.type === 'boolean') {
    return (
      <input
        type="checkbox"
        checked={Boolean(draft)}
        onChange={(event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.checked)}
        onBlur={() => void save()}
        aria-label={`Edit ${column.label}`}
      />
    )
  }

  return (
    <input
      className="input data-table-edit-input"
      type={column.type === 'number' ? 'number' : column.type === 'date' ? 'date' : 'text'}
      value={typeof draft === 'string' || typeof draft === 'number' ? draft : ''}
      disabled={saving}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') void save()
        if (event.key === 'Escape') cancel()
      }}
      onBlur={() => void save()}
      aria-label={`Edit ${column.label}`}
    />
  )
}

export function DraggableHeader({
  id,
  label,
  disabled,
}: {
  id: string
  label: string
  disabled?: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  })
  return (
    <span
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className="data-table-drag-header"
      {...attributes}
      {...listeners}
    >
      {label}
    </span>
  )
}
