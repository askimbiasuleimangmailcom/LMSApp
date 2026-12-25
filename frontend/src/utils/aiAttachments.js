import JSZip from 'jszip'
import mammoth from 'mammoth'

export const MAX_AI_FILE_SIZE = 20 * 1024 * 1024
export const MAX_AI_FILES = 3
const MAX_EXTRACTED_TEXT_LENGTH = 20000
const MAX_ARCHIVE_ENTRY_SIZE = 8 * 1024 * 1024
const MAX_ARCHIVE_TOTAL_SIZE = 40 * 1024 * 1024

const xmlElements = (node, name) => Array.from(node.getElementsByTagName('*'))
  .filter((element) => element.localName === name)

const parseXml = (text) => {
  const document = new DOMParser().parseFromString(text, 'application/xml')
  if (document.getElementsByTagName('parsererror').length) {
    throw new Error('This file is not a valid Office document.')
  }
  return document
}

const loadZip = async (file) => {
  const archive = await JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: false })
  const entries = Object.values(archive.files).filter((entry) => !entry.dir)
  let totalSize = 0
  if (entries.length > 2000) throw new Error('This Office document contains too many entries.')
  for (const entry of entries) {
    const size = entry._data?.uncompressedSize
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_ARCHIVE_ENTRY_SIZE) {
      throw new Error('This Office document contains an entry that is too large to process.')
    }
    totalSize += size
    if (totalSize > MAX_ARCHIVE_TOTAL_SIZE) {
      throw new Error('This Office document expands beyond the supported size.')
    }
  }
  return archive
}

const readZipXml = async (archive, path) => {
  const entry = archive.file(path)
  if (!entry) throw new Error('This Office document is missing required content.')
  return parseXml(await entry.async('string'))
}

const extractXlsxText = async (file) => {
  const archive = await loadZip(file)
  const workbook = await readZipXml(archive, 'xl/workbook.xml')
  const relationships = await readZipXml(archive, 'xl/_rels/workbook.xml.rels')
  const sharedEntry = archive.file('xl/sharedStrings.xml')
  const sharedStrings = sharedEntry
    ? xmlElements(parseXml(await sharedEntry.async('string')), 'si')
      .map((item) => xmlElements(item, 't').map((part) => part.textContent || '').join(''))
    : []
  const targets = new Map(
    xmlElements(relationships, 'Relationship')
      .map((item) => [item.getAttribute('Id'), item.getAttribute('Target')]),
  )
  const sheets = xmlElements(workbook, 'sheet')
  const chunks = []
  let length = 0

  for (const sheet of sheets) {
    const relationId = sheet.getAttribute('r:id') ||
      sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const target = targets.get(relationId)
    if (!target || target.split('/').includes('..')) {
      throw new Error('This spreadsheet contains an invalid worksheet reference.')
    }
    const sheetPath = target.startsWith('/xl/')
      ? target.slice(1)
      : target.startsWith('xl/')
        ? target
        : `xl/${target.replace(/^\/+/, '')}`
    const worksheet = await readZipXml(archive, sheetPath)
    const sheetData = xmlElements(worksheet, 'sheetData')[0]
    if (!sheetData) continue
    const rows = xmlElements(sheetData, 'row').slice(0, 2000)
    const lines = []
    for (const row of rows) {
      const cells = Array.from(row.children).filter((cell) => cell.localName === 'c').slice(0, 100)
      const values = cells.map((cell) => {
        const type = cell.getAttribute('t')
        if (type === 'inlineStr') {
          return xmlElements(cell, 't').map((part) => part.textContent || '').join('')
        }
        const value = xmlElements(cell, 'v')[0]?.textContent || ''
        if (type === 's') return sharedStrings[Number(value)] || ''
        if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE'
        return value
      })
      lines.push(values.join('\t'))
      if (length + lines.join('\n').length > MAX_EXTRACTED_TEXT_LENGTH) break
    }
    const section = `${sheet.getAttribute('name') || 'Sheet'}\n${lines.join('\n')}`
    const remaining = MAX_EXTRACTED_TEXT_LENGTH - length
    if (remaining <= 0) break
    chunks.push(section.slice(0, remaining))
    length += Math.min(section.length, remaining)
    if (length >= MAX_EXTRACTED_TEXT_LENGTH) break
  }
  return chunks.join('\n\n')
}

const extractText = async (file, extension) => {
  if (['txt', 'md', 'csv'].includes(extension)) return file.text()
  if (extension === 'docx') {
    const archive = await loadZip(file)
    if (!archive.file('word/document.xml')) throw new Error('This is not a valid DOCX document.')
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
    return result.value
  }
  if (extension === 'xlsx') return extractXlsxText(file)
  throw new Error('This file format is not supported.')
}

export const readAIFile = async (file) => {
  if (file.size > MAX_AI_FILE_SIZE) {
    throw new Error(`${file.name} is larger than the 20 MB file limit.`)
  }
  const extension = file.name.split('.').pop()?.toLowerCase()
  const supportedTextFormats = ['txt', 'md', 'csv', 'docx', 'xlsx']
  const supportedBinaryFormats = ['pdf', 'png', 'jpg', 'jpeg', 'webp']
  if (![...supportedTextFormats, ...supportedBinaryFormats].includes(extension)) {
    throw new Error(`${file.name} is not supported. Use PDF, DOCX, TXT, Markdown, CSV, XLSX, PNG, JPG, or WebP.`)
  }
  if (supportedBinaryFormats.includes(extension)) {
    return { id: `${file.name}-${file.size}-${file.lastModified}`, name: file.name, size: file.size, file }
  }
  const extracted = await extractText(file, extension)
  const text = extracted.trim()
  if (!text) throw new Error(`${file.name} has no readable text.`)
  return {
    id: `${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    size: file.size,
    text: text.slice(0, MAX_EXTRACTED_TEXT_LENGTH),
    truncated: text.length > MAX_EXTRACTED_TEXT_LENGTH,
  }
}
