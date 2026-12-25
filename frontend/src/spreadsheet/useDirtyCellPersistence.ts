import { useEffect, useRef } from 'react'
import api from '../services/api'
import { useWorkbookStore } from './workbookStore'

export function useDirtyCellPersistence(workbookId: string) {
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!workbookId) return undefined
    let retryCount = 0
    const flush = async () => {
      const snapshot = useWorkbookStore.getState()
      if (snapshot.activeWorkbookId !== workbookId) return
      const dirtyMutations = snapshot.dirtyMutations
      const entries = Object.entries(dirtyMutations)
      if (!entries.length) return
      const mutations = entries.map(([address, cell]) => (
        cell === null
          ? { address, delete: true }
          : {
              address,
              v: cell.v,
              f: cell.f,
              s: cell.s,
              validation: cell.validation,
              comment: cell.comment,
            }
      ))
      try {
        await api.patch(`/workbooks/${workbookId}/cells/batch`, {
          sheetId: snapshot.activeSheetId,
          mutations,
        }, { feedback: false })
        const current = useWorkbookStore.getState()
        if (current.activeWorkbookId === workbookId) {
          current.clearDirtyMutations(dirtyMutations)
        }
        retryCount = 0
      } catch {
        const current = useWorkbookStore.getState()
        if (current.activeWorkbookId !== workbookId) return
        current.setSaveStatus('Save failed')
        if (retryCount < 2) {
          retryCount += 1
          timerRef.current = window.setTimeout(() => { void flush() }, retryCount * 1000)
        }
      }
    }

    const schedule = () => {
      window.clearTimeout(timerRef.current)
      retryCount = 0
      timerRef.current = window.setTimeout(() => { void flush() }, 1000)
    }

    const unsubscribe = useWorkbookStore.subscribe((state, previous) => {
      if (state.dirtyMutations === previous.dirtyMutations) return
      if (state.activeWorkbookId !== workbookId || !Object.keys(state.dirtyMutations).length) return
      schedule()
    })

    return () => {
      unsubscribe()
      window.clearTimeout(timerRef.current)
      const snapshot = useWorkbookStore.getState()
      if (snapshot.activeWorkbookId === workbookId && Object.keys(snapshot.dirtyMutations).length) {
        void flush()
      }
    }
  }, [workbookId])
}
