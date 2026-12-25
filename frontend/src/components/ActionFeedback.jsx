import { useEffect, useRef, useState } from 'react'

let nextToastId = 0

function ActionFeedback() {
  const [toasts, setToasts] = useState([])
  const [dialogs, setDialogs] = useState([])
  const promptRef = useRef(null)
  const dialogRef = useRef(null)

  useEffect(() => {
    const handleFeedback = (event) => {
      const toast = { ...event.detail, id: `toast-${++nextToastId}` }
      setToasts((current) => [...current, toast])
      window.setTimeout(() => {
        setToasts((current) => current.filter(({ id }) => id !== toast.id))
      }, toastDuration(toast.message))
    }
    const handleDialog = (event) => setDialogs((current) => [...current, event.detail])
    window.addEventListener('app:feedback', handleFeedback)
    window.addEventListener('app:feedback-dialog', handleDialog)
    return () => {
      window.removeEventListener('app:feedback', handleFeedback)
      window.removeEventListener('app:feedback-dialog', handleDialog)
    }
  }, [])

  const activeDialog = dialogs[0]
  const dialogAnchor = activeDialog?.anchor?.rect
  const dialogPosition = dialogAnchor ? {
    left: Math.max(12, Math.min(dialogAnchor.left, window.innerWidth - 452)),
    top: dialogTop(dialogAnchor),
  } : undefined
  const finishDialog = (result) => {
    if (!activeDialog) return
    activeDialog.resolve(result)
    setDialogs((current) => current.slice(1))
  }
  const submitPrompt = (event) => {
    event.preventDefault()
    finishDialog(promptRef.current?.value ?? '')
  }

  useEffect(() => {
    if (!activeDialog) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [activeDialog])

  useEffect(() => {
    if (!activeDialog) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        activeDialog.resolve(activeDialog.type === 'prompt' ? null : false)
        setDialogs((current) => current[0]?.id === activeDialog.id ? current.slice(1) : current)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...(dialogRef.current?.querySelectorAll('button, input, [href], select, textarea') || [])]
        .filter((element) => !element.disabled)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    dialogRef.current?.querySelector('input, button')?.focus()
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      if (activeDialog.restoreFocus?.isConnected) activeDialog.restoreFocus.focus()
    }
  }, [activeDialog])

  return (
    <>
      <div className="action-feedback-stack" aria-live="polite" aria-relevant="additions">
        {toasts.map((toast, index) => {
          const { id, message, type, anchor } = toast
          const precedingAtAnchor = anchor
            ? toasts.slice(0, index).filter((item) => (
              item.anchor?.rect.left === anchor.rect.left &&
              item.anchor?.rect.top === anchor.rect.top
            ))
            : []
          const offset = precedingAtAnchor.reduce((total, item) => total + toastHeight(item.message) + 8, 0)
          return (
          <div
            className={`action-feedback-toast is-${type}${anchor ? ' is-anchored' : ''}`}
            key={id}
            role={type === 'error' ? 'alert' : 'status'}
            style={anchor ? toastPosition(anchor.rect, offset, message) : undefined}
          >
            <span>{message}</span>
            <button
              type="button"
              className="action-feedback-dismiss"
              aria-label="Dismiss notification"
              onClick={() => setToasts((current) => current.filter((toast) => toast.id !== id))}
            >
              ×
            </button>
          </div>
          )
        })}
      </div>
      {activeDialog && (
        <div className="action-feedback-backdrop">
          <section
            className={`action-feedback-dialog${dialogAnchor ? ' is-anchored' : ''}`}
            style={dialogPosition}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="action-feedback-dialog-title"
          >
            <h2 id="action-feedback-dialog-title">{activeDialog.type === 'prompt' ? 'Please confirm' : 'Confirm action'}</h2>
            <p>{activeDialog.message}</p>
            {activeDialog.type === 'prompt' ? (
              <form onSubmit={submitPrompt}>
                <input
                  className="input"
                  ref={promptRef}
                  key={activeDialog.id}
                  type="text"
                  defaultValue={activeDialog.defaultValue}
                  aria-label="Confirmation value"
                  autoFocus
                />
                <div className="action-feedback-dialog-actions">
                  <button className="btn btn-secondary" type="button" onClick={() => finishDialog(null)}>Cancel</button>
                  <button className="btn btn-primary" type="submit">Continue</button>
                </div>
              </form>
            ) : (
              <div className="action-feedback-dialog-actions">
                <button className="btn btn-secondary" type="button" onClick={() => finishDialog(false)}>Cancel</button>
                <button
                  className={`btn ${activeDialog.destructive ? 'btn-danger' : 'btn-primary'}`}
                  type="button"
                  onClick={() => finishDialog(true)}
                >
                  {activeDialog.confirmLabel}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}

function toastDuration(message = '') {
  return Math.min(8000, Math.max(1800, 1400 + message.length * 28))
}

function toastHeight(message = '') {
  return Math.max(56, 28 + Math.ceil(message.length / 45) * 18)
}

function toastPosition(rect, offset, message) {
  const width = Math.min(380, window.innerWidth - 24)
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))
  const belowTop = rect.bottom + 10 + offset
  const estimatedHeight = toastHeight(message)
  const top = belowTop + estimatedHeight <= window.innerHeight - 12
    ? belowTop
    : Math.max(12, rect.top - estimatedHeight - 10 - offset)
  return { left, top, width }
}

function dialogTop(rect) {
  const estimatedHeight = 300
  const belowTop = rect.bottom + 12
  if (belowTop + estimatedHeight <= window.innerHeight - 12) return belowTop
  return Math.max(12, Math.min(rect.top - estimatedHeight - 12, window.innerHeight - estimatedHeight - 12))
}

export default ActionFeedback
