import { useEffect, useRef } from 'react'
import { io, type Socket } from 'socket.io-client'
import * as Y from 'yjs'
import { useWorkbookStore, type SheetCell } from './workbookStore'

const collaboratorColors = ['#2563eb', '#9333ea', '#059669', '#ea580c', '#dc2626', '#0891b2']
const REMOTE_ORIGIN = {}

const isSheetCell = (value: unknown): value is SheetCell => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return 'v' in candidate && typeof candidate.f === 'string' &&
    Boolean(candidate.s) && typeof candidate.s === 'object' && !Array.isArray(candidate.s)
}

export type RemoteCursor = {
  id: string
  name: string
  cell: { row: number; column: number }
  sheetId: string
  color: string
}

export function useSpreadsheetCollaboration(workbookId: string) {
  const socketRef = useRef<Socket | null>(null)
  const docRef = useRef<Y.Doc | null>(null)
  const setRemoteCursor = useWorkbookStore((state) => state.setRemoteCursor)
  const removeRemoteCursor = useWorkbookStore((state) => state.removeRemoteCursor)

  useEffect(() => {
    const token = localStorage.getItem('lms_token')
    if (!workbookId || !token) return undefined

    const origin = (import.meta.env.VITE_API_URL || 'http://localhost:5000')
      .trim()
      .replace(/\/api\/?$/, '')
    const socket = io(origin, {
      auth: { token },
      transports: ['websocket', 'polling'],
    })
    const doc = new Y.Doc()
    const cells = doc.getMap<unknown>('sheet-cells')
    const styles = doc.getMap<unknown>('sheet-styles')
    socketRef.current = socket
    docRef.current = doc

    socket.emit('workbook:join', { workbookId })
    socket.on('yjs:sync', (update: number[]) => {
      Y.applyUpdate(doc, Uint8Array.from(update), REMOTE_ORIGIN)
    })
    socket.on('yjs:update', ({ update }: { workbookId: string; update: number[] }) => {
      Y.applyUpdate(doc, Uint8Array.from(update), REMOTE_ORIGIN)
    })
    socket.on('presence:cursor', ({ user, cell, sheetId }: {
      user: { id: string; name: string }
      cell: { row: number; column: number }
      sheetId: string
    }) => {
      if (!user?.id) return
      const hash = [...user.id].reduce((total, character) => total + character.charCodeAt(0), 0)
      setRemoteCursor(user.id, {
        name: user.name,
        color: collaboratorColors[hash % collaboratorColors.length],
        cell,
        sheetId,
      })
    })

    const broadcastUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE_ORIGIN) return
      socket.emit('yjs:update', { workbookId, update: Array.from(update) })
    }
    doc.on('update', broadcastUpdate)

    const applyRemoteMap = (event: Y.YMapEvent<unknown>, transaction: Y.Transaction) => {
      if (transaction.origin !== REMOTE_ORIGIN) return
      const state = useWorkbookStore.getState()
      for (const [address, change] of event.changes.keys) {
        if (typeof address !== 'string') continue
        const match = /^([^:]+):(\d+):(\d+)$/i.exec(address)
        if (!match) continue
        const [, sheetId, rowText, columnText] = match
        const row = Number(rowText)
        const column = Number(columnText)
        if (event.target === cells) {
          const value = change.action === 'delete' ? null : cells.get(address)
          if (value === null) {
            state.applyRemoteCell(sheetId, row, column, null)
          } else if (isSheetCell(value)) {
            state.applyRemoteCell(sheetId, row, column, value)
          }
        } else {
          const style = change.action === 'delete' ? {} : styles.get(address)
          const current = useWorkbookStore.getState().cells[`${sheetId}:${row}:${column}`]
          state.applyRemoteCell(sheetId, row, column, {
            ...(current || { v: null, f: '', s: {} }),
            s: style && typeof style === 'object' && !Array.isArray(style)
              ? Object.fromEntries(Object.entries(style))
              : {},
          })
        }
      }
    }
    cells.observe(applyRemoteMap)
    styles.observe(applyRemoteMap)

    return () => {
      cells.unobserve(applyRemoteMap)
      styles.unobserve(applyRemoteMap)
      doc.off('update', broadcastUpdate)
      socket.disconnect()
      doc.destroy()
      socketRef.current = null
      docRef.current = null
    }
  }, [workbookId, removeRemoteCursor, setRemoteCursor])

  const updateCell = (sheetId: string, row: number, column: number, value: unknown) => {
    const doc = docRef.current
    if (!doc) return
    const cells = doc.getMap<unknown>('sheet-cells')
    cells.set(`${sheetId}:${row}:${column}`, value)
  }

  const updateCells = (
    sheetId: string,
    changes: Array<{ row: number; column: number; value: unknown }>,
  ) => {
    const doc = docRef.current
    if (!doc) return
    const cells = doc.getMap<unknown>('sheet-cells')
    doc.transact(() => {
      for (const { row, column, value } of changes) {
        cells.set(`${sheetId}:${row}:${column}`, value)
      }
    })
  }

  const updateStyle = (sheetId: string, row: number, column: number, style: Record<string, unknown>) => {
    const doc = docRef.current
    if (!doc) return
    const styles = doc.getMap<unknown>('sheet-styles')
    styles.set(`${sheetId}:${row}:${column}`, style)
  }

  const broadcastCursor = (sheetId: string, row: number, column: number) => {
    socketRef.current?.emit('presence:cursor', {
      workbookId,
      sheetId,
      cell: { row, column },
    })
  }

  return { updateCell, updateCells, updateStyle, broadcastCursor }
}
