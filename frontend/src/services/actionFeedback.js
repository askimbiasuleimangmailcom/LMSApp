const FEEDBACK_EVENT = 'app:feedback'
const DIALOG_EVENT = 'app:feedback-dialog'
let nextId = 0
let lastActionTarget = null

const actionSelector = 'button, a, [role="button"], input[type="submit"], input[type="button"]'
const elementForAction = (target) => {
  const element = target instanceof Element ? target : target?.parentElement
  return element?.closest(actionSelector) || null
}

export function captureActionTarget(target) {
  let element = elementForAction(target)
  if (!element && target instanceof HTMLFormElement) {
    element = target.querySelector('button[type="submit"], input[type="submit"]')
  }
  if (!element) return
  const rect = element.getBoundingClientRect()
  lastActionTarget = {
    element,
    rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
    capturedAt: Date.now(),
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (event) => captureActionTarget(event.target), true)
  document.addEventListener('click', (event) => captureActionTarget(event.target), true)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') captureActionTarget(event.target)
  }, true)
  document.addEventListener('submit', (event) => {
    captureActionTarget(event.submitter || event.target)
  }, true)
}

export function getActionAnchor() {
  if (!lastActionTarget || Date.now() - lastActionTarget.capturedAt > 10000) return null
  const { element, rect: savedRect } = lastActionTarget
  if (!element.isConnected) return { rect: savedRect }
  const currentRect = element.getBoundingClientRect()
  return {
    rect: {
      left: currentRect.left,
      top: currentRect.top,
      right: currentRect.right,
      bottom: currentRect.bottom,
      width: currentRect.width,
      height: currentRect.height,
    },
  }
}

const getRestoreFocusTarget = () => lastActionTarget?.element || null

export function notifyUser(message, type = 'success', anchor = getActionAnchor()) {
  if (!message || typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(FEEDBACK_EVENT, {
    detail: { message, type, anchor },
  }))
}

export function confirmAction(message, options = {}) {
  if (typeof window === 'undefined') return Promise.resolve(false)
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(DIALOG_EVENT, {
      detail: {
        id: `dialog-${++nextId}`,
        type: 'confirm',
        message,
        confirmLabel: options.confirmLabel || 'Continue',
        destructive: options.destructive || false,
        anchor: getActionAnchor(),
        restoreFocus: getRestoreFocusTarget(),
        resolve,
      },
    }))
  })
}

export function promptAction(message, defaultValue = '') {
  if (typeof window === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(DIALOG_EVENT, {
      detail: {
        id: `dialog-${++nextId}`,
        type: 'prompt',
        message,
        defaultValue,
        anchor: getActionAnchor(),
        restoreFocus: getRestoreFocusTarget(),
        resolve,
      },
    }))
  })
}
