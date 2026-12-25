import {
  HyperFormula,
  type CellValue,
  type ConfigParams,
  type RawCellContent,
  type SerializedNamedExpression,
  type SimpleCellAddress,
  type Sheets,
} from 'hyperformula'

export type SheetMatrix = RawCellContent[][]

export type CalculationErrorCode =
  | '#CIRC!'
  | '#SPILL!'
  | '#REF!'
  | '#VALUE!'
  | '#NAME?'
  | '#DIV/0!'

export class SpreadsheetCalculationEngine {
  private static instance: SpreadsheetCalculationEngine | undefined
  private engine: HyperFormula

  private constructor(sheets: Sheets = {}, config: Partial<ConfigParams> = {}) {
    this.engine = Object.keys(sheets).length
      ? HyperFormula.buildFromSheets(sheets, {
          useColumnIndex: true,
          useArrayArithmetic: true,
          smartRounding: false,
          leapYear1900: false,
          ...config,
        })
      : HyperFormula.buildEmpty({
          useColumnIndex: true,
          useArrayArithmetic: true,
          smartRounding: false,
          leapYear1900: false,
          maxRows: 100000,
          maxColumns: 10000,
          ...config,
        })
  }

  static getInstance(sheets?: Sheets, config?: Partial<ConfigParams>): SpreadsheetCalculationEngine {
    if (!SpreadsheetCalculationEngine.instance) {
      SpreadsheetCalculationEngine.instance = new SpreadsheetCalculationEngine(sheets, config)
    }
    return SpreadsheetCalculationEngine.instance
  }

  static reset(sheets: Sheets = {}, config?: Partial<ConfigParams>): SpreadsheetCalculationEngine {
    SpreadsheetCalculationEngine.instance?.destroy()
    SpreadsheetCalculationEngine.instance = new SpreadsheetCalculationEngine(sheets, config)
    return SpreadsheetCalculationEngine.instance
  }

  destroy(): void {
    this.engine.destroy()
    if (SpreadsheetCalculationEngine.instance === this) {
      SpreadsheetCalculationEngine.instance = undefined
    }
  }

  syncSheets(sheets: Sheets): void {
    for (const name of this.engine.getSheetNames()) {
      const id = this.engine.getSheetId(name)
      if (id !== undefined) this.engine.removeSheet(id)
    }
    for (const [name, matrix] of Object.entries(sheets)) {
      this.engine.addSheet(name)
      const id = this.engine.getSheetId(name)
      if (id !== undefined) this.engine.setSheetContent(id, matrix)
    }
  }

  setNamedRange(name: string, expression: string, sheetId = 0): void {
    if (this.engine.isItPossibleToAddNamedExpression(name, expression, sheetId)) {
      this.engine.addNamedExpression(name, expression, sheetId)
    }
  }

  setNamedRanges(namedRanges: Record<string, string>, sheetId = 0): void {
    for (const [name, expression] of Object.entries(namedRanges)) {
      this.setNamedRange(name, expression, sheetId)
    }
  }

  setSheetContent(sheetName: string, matrix: SheetMatrix): void {
    let sheetId = this.engine.getSheetId(sheetName)
    if (sheetId === undefined) {
      this.engine.addSheet(sheetName)
      sheetId = this.engine.getSheetId(sheetName)
    }
    if (sheetId !== undefined) this.engine.setSheetContent(sheetId, matrix)
  }

  setCrossSheetContents(sheets: Record<string, SheetMatrix>): void {
    for (const [sheetName, matrix] of Object.entries(sheets)) {
      this.setSheetContent(sheetName, matrix)
    }
  }

  setCell(sheetName: string, row: number, column: number, value: RawCellContent): void {
    const sheetId = this.engine.getSheetId(sheetName)
    if (sheetId === undefined) return
    this.engine.setCellContents({ sheet: sheetId, row, col: column }, value)
  }

  getCellValue(sheetName: string, row: number, column: number): CellValue {
    const sheetId = this.engine.getSheetId(sheetName)
    if (sheetId === undefined) return null
    return this.getCellValueByAddress({ sheet: sheetId, row, col: column })
  }

  getCellValueByAddress(address: SimpleCellAddress): CellValue {
    const value = this.engine.getCellValue(address)
    if (value && typeof value === 'object' && 'value' in value) {
      const detailed = String((value as { value: unknown }).value)
      if (detailed.startsWith('#')) return detailed
    }
    return value
  }

  getSheetValues(sheetName: string): unknown[][] {
    const sheetId = this.engine.getSheetId(sheetName)
    if (sheetId === undefined) return []
    return this.engine.getSheetValues(sheetId) as unknown[][]
  }

  getFormula(sheetName: string, row: number, column: number): string | undefined {
    const sheetId = this.engine.getSheetId(sheetName)
    if (sheetId === undefined) return undefined
    return this.engine.getCellFormula({ sheet: sheetId, row, col: column })
  }

  detectErrors(sheetName: string, row: number, column: number): CalculationErrorCode | null {
    const value = this.getCellValue(sheetName, row, column)
    if (typeof value !== 'string') return null
    if (value === '#CYCLE!' || value.toUpperCase().includes('CIRC')) return '#CIRC!'
    if (value === '#SPILL!' || value.toUpperCase().includes('SPILL')) return '#SPILL!'
    if (value === '#REF!' || value === '#VALUE!' || value === '#NAME?' || value === '#DIV/0!') return value
    return null
  }

  detectCircularReferences(): string[] {
    const errors: string[] = []
    for (const sheetName of this.engine.getSheetNames()) {
      const sheetId = this.engine.getSheetId(sheetName)
      if (sheetId === undefined) continue
      const values = this.engine.getSheetValues(sheetId)
      for (let row = 0; row < values.length; row += 1) {
        for (let column = 0; column < (values[row]?.length || 0); column += 1) {
          if (this.detectErrors(sheetName, row, column) === '#CIRC!') {
            errors.push(`${sheetName}!${this.addressToA1(row, column)}`)
          }
        }
      }
    }
    return errors
  }

  isCircularReference(sheetName: string, row: number, column: number): boolean {
    return this.detectErrors(sheetName, row, column) === '#CIRC!'
  }

  resolveSpillRange(sheetName: string, row: number, column: number): string | null {
    const value = this.getCellValue(sheetName, row, column)
    if (Array.isArray(value)) {
      const height = value.length
      const width = value.reduce((maximum, current) => Math.max(maximum, Array.isArray(current) ? current.length : 1), 1)
      return `${this.addressToA1(row, column)}:${this.addressToA1(row + height - 1, column + width - 1)}`
    }
    return null
  }

  private addressToA1(row: number, column: number): string {
    let name = ''
    let current = column + 1
    while (current > 0) {
      const remainder = (current - 1) % 26
      name = String.fromCharCode(65 + remainder) + name
      current = Math.floor((current - 1) / 26)
    }
    return `${name}${row + 1}`
  }

  exportState(): unknown {
    return this.engine.getAllSheetsSerialized()
  }

  addNamedExpression(name: string, expression: string, sheetId = 0): void {
    this.setNamedRange(name, expression, sheetId)
  }

  listNamedExpressions(): SerializedNamedExpression[] {
    return this.engine.getAllNamedExpressionsSerialized()
  }
}

export const calculationEngine = SpreadsheetCalculationEngine.getInstance()
