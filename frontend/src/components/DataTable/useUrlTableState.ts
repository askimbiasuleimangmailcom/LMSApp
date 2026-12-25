import { useEffect, useMemo, useState } from 'react'
import type { DataTableDensity, DataTableFilter, DataTableSort } from './types'

export function useUrlTableState(tableKey: string) {
  const readParam = (name: string) => new URLSearchParams(window.location.search).get(`${tableKey}_${name}`)

  const [query, setQuery] = useState(() => readParam('q') || '')
  const [filters, setFilters] = useState<DataTableFilter[]>(() => {
    try { return JSON.parse(readParam('filters') || '[]') as DataTableFilter[] } catch { return [] }
  })
  const [sorting, setSorting] = useState<DataTableSort[]>(() => {
    try { return JSON.parse(readParam('sort') || '[]') as DataTableSort[] } catch { return [] }
  })
  const [density, setDensity] = useState<DataTableDensity>(() =>
    (readParam('density') as DataTableDensity) || 'comfortable'
  )

  const state = useMemo(() => ({ query, filters, sorting, density }), [query, filters, sorting, density])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    params.set(`${tableKey}_q`, query)
    params.set(`${tableKey}_filters`, JSON.stringify(filters))
    params.set(`${tableKey}_sort`, JSON.stringify(sorting))
    params.set(`${tableKey}_density`, density)
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
  }, [tableKey, query, filters, sorting, density])

  return { ...state, setQuery, setFilters, setSorting, setDensity }
}
