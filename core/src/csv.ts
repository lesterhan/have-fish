// Reading a bank's CSV: its header names, and each row's cells and physical line.

export type CsvRow = { line: number; cells: string[] }
export type CsvTable = { header: string[]; rows: CsvRow[] }
export type CsvRefusal =
  | { why: 'empty' }
  | { why: 'tooFew' }
  | { why: 'repeated'; name: string }
  | { why: 'quote'; line: number }
  | { why: 'ragged'; line: number; cells: number; columns: number }

const DELIMITERS = [',', ';', '\t', '|'] as const

function countOutsideQuotes(line: string, delimiter: string): number {
  let count = 0
  let inQuotes = false
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && ch === delimiter) count++
  }
  return count
}

function detectDelimiter(text: string): string {
  const headerLine = text.split('\n').find((line) => line.trim().length > 0) ?? ''
  let best: string = ','
  let bestCount = -1
  for (const delimiter of DELIMITERS) {
    const count = countOutsideQuotes(headerLine, delimiter)
    if (count > bestCount) {
      best = delimiter
      bestCount = count
    }
  }
  return best
}

export function readCsv(
  text: string,
): { ok: true; table: CsvTable } | { ok: false; refusal: CsvRefusal } {
  const clean = (text.startsWith('\uFEFF') ? text.slice(1) : text)
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
  const delimiter = detectDelimiter(clean)
  const records: CsvRow[] = []
  let i = 0
  let line = 1

  while (i < clean.length) {
    const start = i
    const startLine = line
    const cells: string[] = []
    let field = ''
    let inQuotes = false
    let quoteLine = 0
    while (i < clean.length) {
      const ch = clean[i]
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"'
            i += 2
            continue
          }
          inQuotes = false
          i++
          continue
        }
        if (ch === '\n') line++
        field += ch
        i++
        continue
      }
      if (ch === '"' && field === '') {
        inQuotes = true
        quoteLine = line
        i++
        continue
      }
      if (ch === delimiter) {
        cells.push(field)
        field = ''
        i++
        continue
      }
      if (ch === '\n') {
        i++
        line++
        break
      }
      field += ch
      i++
    }
    if (inQuotes) return { ok: false, refusal: { why: 'quote', line: quoteLine } }
    cells.push(field)
    if (clean.slice(start, i).trim() === '') continue
    records.push({ line: startLine, cells })
  }

  if (records.length === 0) return { ok: false, refusal: { why: 'empty' } }
  const [head, ...body] = records
  if (head === undefined) return { ok: false, refusal: { why: 'empty' } }
  const header = head.cells.map((name) => name.trim())
  const seen = new Set<string>()
  for (const name of header) {
    if (name === '') continue
    if (seen.has(name)) return { ok: false, refusal: { why: 'repeated', name } }
    seen.add(name)
  }
  if (seen.size < 3) return { ok: false, refusal: { why: 'tooFew' } }
  if (body.length === 0) return { ok: false, refusal: { why: 'empty' } }
  for (const row of body) {
    if (row.cells.length !== header.length) {
      return {
        ok: false,
        refusal: {
          why: 'ragged',
          line: row.line,
          cells: row.cells.length,
          columns: header.length,
        },
      }
    }
  }
  return { ok: true, table: { header, rows: body } }
}
