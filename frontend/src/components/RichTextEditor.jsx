import { lazy, Suspense } from 'react'

const RichTextEditorImpl = lazy(() => import('./RichTextEditorImpl.jsx'))

function RichTextEditor(props) {
  return (
    <Suspense fallback={(
      <div className="rich-text-editor" role="status">
        {props.name && <input type="hidden" name={props.name} value={props.value ?? props.defaultValue ?? ''} />}
        <span className="rich-text-label">{props.label || 'Rich text'}</span>
        <div className="rich-text-loading">Loading formatting tools...</div>
      </div>
    )}>
      <RichTextEditorImpl {...props} />
    </Suspense>
  )
}

export default RichTextEditor
