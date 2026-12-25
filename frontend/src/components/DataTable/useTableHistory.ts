import { useCallback, useState } from 'react'

export type HistoryState<T> = {
  past: T[]
  present: T
  future: T[]
}

export function useTableHistory<T>(initial: T) {
  const [history, setHistory] = useState<HistoryState<T>>({
    past: [],
    present: initial,
    future: [],
  })

  const set = useCallback((next: T | ((current: T) => T)) => {
    setHistory((current) => {
      const resolved = typeof next === 'function'
        ? (next as (value: T) => T)(current.present)
        : next
      if (Object.is(resolved, current.present)) return current
      return { past: [...current.past.slice(-49), current.present], present: resolved, future: [] }
    })
  }, [])

  const undo = useCallback(() => {
    setHistory((current) => {
      if (!current.past.length) return current
      const previous = current.past[current.past.length - 1]
      return { past: current.past.slice(0, -1), present: previous, future: [current.present, ...current.future] }
    })
  }, [])

  const redo = useCallback(() => {
    setHistory((current) => {
      if (!current.future.length) return current
      const next = current.future[0]
      return { past: [...current.past, current.present], present: next, future: current.future.slice(1) }
    })
  }, [])

  const reset = useCallback((value: T) => setHistory({ past: [], present: value, future: [] }), [])

  return {
    value: history.present,
    set,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  }
}
