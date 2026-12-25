import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import type { DataTableColumn, DataTableRow } from './types'

const exportRows = (rows: DataTableRow[], columns: DataTableColumn[]) =>
  rows.map((row) => Object.fromEntries(columns
    .filter((column) => column.id !== '_actions')
    .map((column) => [column.label, row[column.id] ?? ''])))

export function exportTableCsv(rows: DataTableRow[], columns: DataTableColumn[], filename: string) {
  const csv = Papa.unparse(exportRows(rows, columns))
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${filename}.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}

export function exportTableXlsx(rows: DataTableRow[], columns: DataTableColumn[], filename: string) {
  const worksheet = XLSX.utils.json_to_sheet(exportRows(rows, columns))
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data')
  XLSX.writeFile(workbook, `${filename}.xlsx`)
}
