// Reading a bank's CSV: its header names, and each row's cells and physical line.

/** A record: its first line, the line it ends on only when it spans lines, and its cells. */
export type CsvRow = { line: number; last?: number; cells: string[] }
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

function headerLineOf(text: string): string {
  let from = 0
  while (from <= text.length) {
    const at = text.indexOf('\n', from)
    const line = text.slice(from, at === -1 ? text.length : at)
    if (line.trim().length > 0) return line
    if (at === -1) break
    from = at + 1
  }
  return ''
}

function detectDelimiter(text: string): string {
  const headerLine = headerLineOf(text)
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

function recordsOf(
  text: string,
  delimiter: string,
): { ok: true; records: CsvRow[] } | { ok: false; refusal: { why: 'quote'; line: number } } {
  const records: CsvRow[] = []
  let i = 0
  let line = 1

  while (i < text.length) {
    const start = i
    const startLine = line
    let lastLine = line
    const cells: string[] = []
    let field = ''
    let inQuotes = false
    let closed = false
    let quoteLine = 0
    while (i < text.length) {
      const ch = text[i]
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"'
            i += 2
            continue
          }
          inQuotes = false
          closed = true
          i++
          continue
        }
        if (ch === '\n') {
          line++
          lastLine = line
        }
        field += ch
        i++
        continue
      }
      if (closed && ch !== delimiter && ch !== '\n') {
        // Only spaces or tabs may follow a closing quote: anything else and the quotes don't pair.
        if (ch !== ' ' && ch !== '\t') {
          return { ok: false, refusal: { why: 'quote', line: quoteLine } }
        }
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
        closed = false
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
    if (text.slice(start, i).trim() === '') continue
    records.push({
      line: startLine,
      ...(lastLine > startLine ? { last: lastLine } : {}),
      cells,
    })
  }
  return { ok: true, records }
}

export function readCsv(
  text: string,
): { ok: true; table: CsvTable } | { ok: false; refusal: CsvRefusal } {
  const clean = (text.startsWith('\uFEFF') ? text.slice(1) : text)
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
  const parsed = recordsOf(clean, detectDelimiter(clean))
  if (!parsed.ok) return parsed
  const [head, ...body] = parsed.records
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
