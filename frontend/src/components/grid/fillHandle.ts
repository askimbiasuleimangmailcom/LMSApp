const isDateLike = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

const shiftReference = (formula: string, rowOffset: number, columnOffset: number): string =>
  formula.replace(/([=$]?)([A-Z]+)(\$?)([0-9]+)/gi, (match, prefix: string, letters: string, dollarRow: string, rowText: string) => {
    if (prefix === '$') return match
    if (dollarRow === '$') {
      let column = 0
      for (const character of letters.toUpperCase()) column = column * 26 + character.charCodeAt(0) - 64
      return `$${letters.toUpperCase()}$${rowText}`
    }
    let column = 0
    for (const character of letters.toUpperCase()) column = column * 26 + character.charCodeAt(0) - 64
    const nextColumn = column - 1 + columnOffset
    if (nextColumn < 0) return match
    const nextRow = Number(rowText) - 1 + rowOffset
    if (nextRow < 0) return match
    let columnName = ''
    let value = nextColumn + 1
    while (value > 0) {
      value -= 1
      columnName = String.fromCharCode(65 + (value % 26)) + columnName
      value = Math.floor(value / 26)
    }
    return `${columnName}${nextRow + 1}`
  })

export function fillSequence(source: unknown[], length: number): unknown[] {
  if (!source.length || length <= 0) return []
  if (source.length === 1) {
    const value = source[0]
    if (typeof value === 'number') {
      return Array.from({ length }, (_, index) => value + index + 1)
    }
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const date = new Date(`${value}T00:00:00.000Z`)
      return Array.from({ length }, (_, index) => {
        const next = new Date(date)
        next.setUTCDate(next.getUTCDate() + index + 1)
        return next.toISOString().slice(0, 10)
      })
    }
  }

  const first = source[0]
  const second = source[1]
  if (typeof first === 'number' && typeof second === 'number') {
    const step = second - first
    return Array.from({ length }, (_, index) => Number(first) + step * (source.length + index))
  }
  if (isDateLike(String(first)) && isDateLike(String(second))) {
    const firstDate = new Date(`${first}T00:00:00.000Z`)
    const secondDate = new Date(`${second}T00:00:00.000Z`)
    const step = (secondDate.getTime() - firstDate.getTime()) / 86400000
    return Array.from({ length }, (_, index) => {
      const next = new Date(firstDate)
      next.setUTCDate(next.getUTCDate() + Math.round(step * (source.length + index)))
      return next.toISOString().slice(0, 10)
    })
  }
  if (typeof first === 'string' && typeof second === 'string') {
    const endsInNumber = /(.*?)(\d+)$/.exec(second)
    if (endsInNumber) {
      const prefix = endsInNumber[1]
      const firstNumber = Number(endsInNumber[2])
      const width = endsInNumber[2].length
      return Array.from({ length }, (_, index) =>
        `${prefix}${String(firstNumber + index + 1).padStart(width, '0')}`)
    }
  }
  const last = source[source.length - 1]
  return Array.from({ length }, () => last)
}

export function shiftFormula(formula: string, rowOffset: number, columnOffset: number): string {
  if (!formula.startsWith('=')) return formula
  return `=${shiftReference(formula.slice(1), rowOffset, columnOffset)}`
}

export function flashFillPattern(source: unknown[], targetLength: number): unknown[] {
  if (!source.length) return []
  const prefixMatch = source.map((value) => String(value).match(/^([^0-9]*)(.*)$/)).filter(Boolean)
  if (prefixMatch.length === source.length) {
    const prefixes = prefixMatch.map((match) => match?.[1] || '')
    if (prefixes.every((prefix) => prefix === prefixes[0])) {
      const suffixes = prefixMatch.map((match) => match?.[2] || '')
      const lastNumber = suffixes.map((value) => Number(value)).filter(Number.isFinite)
      if (lastNumber.length >= 2) {
        const step = lastNumber[lastNumber.length - 1] - lastNumber[lastNumber.length - 2]
        return Array.from({ length: targetLength }, (_, index) =>
          `${prefixes[0]}${lastNumber[lastNumber.length - 1] + step * (index + 1)}`)
      }
    }
  }
  const last = source[source.length - 1]
  return Array.from({ length: targetLength }, () => last)
}
