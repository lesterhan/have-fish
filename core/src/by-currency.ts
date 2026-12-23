// Reading one statement for an account in each of its currencies: every line as the account of
// its currency reads it, and moves only from the account it goes into.

import type { CsvTable } from './csv'
import {
  type LineProblem,
  type Mapping,
  type NeitherRow,
  readStatement,
  type StatementRow,
} from './statement'

/** A statement read for an account in each currency: readAs, each line read as another's. */
export type ByCurrency =
  | { ok: true; rows: StatementRow[]; neither: NeitherRow[]; readAs: ReadonlyMap<number, string> }
  | { ok: false; lines: LineProblem[] }

function codeTable(table: CsvTable, mapping: Mapping, code: string): CsvTable {
  if (mapping.currency === null) return { header: table.header, rows: [] }
  const at = table.header.indexOf(mapping.currency)
  if (at === -1) return { header: table.header, rows: [] }
  return {
    header: table.header,
    rows: table.rows.filter((row) => (row.cells[at] ?? '').trim().toUpperCase() === code),
  }
}

function withoutMove(mapping: Mapping): Mapping {
  if (mapping.amount.kind !== 'direction' || mapping.amount.move === undefined) return mapping
  const amount = { ...mapping.amount }
  delete amount.move
  return { ...mapping, amount }
}

/** Each line as the account of its currency reads it: held's, or one of also's. */
export function readByCurrency(
  table: CsvTable,
  mapping: Mapping,
  held: string,
  also: readonly string[],
  other?: string,
): ByCurrency {
  if (also.includes(held) || new Set(also).size !== also.length) {
    throw new RangeError('each currency is read once')
  }
  const first = readStatement(table, mapping, held, other)
  if (also.length === 0) return first.ok ? { ...first, readAs: new Map() } : first
  const rest = withoutMove(mapping)
  const others = also.map((code) => ({
    code,
    read: readStatement(codeTable(table, mapping, code), rest, code),
  }))
  const lines: LineProblem[] = []
  const listed = new Set<number>()
  const add = (problems: readonly LineProblem[], code?: string): void => {
    for (const problem of problems) {
      if (listed.has(problem.line)) continue
      listed.add(problem.line)
      lines.push(
        code !== undefined && problem.why === 'fits' && problem.currency === undefined
          ? { ...problem, currency: code }
          : problem,
      )
    }
  }
  if (!first.ok) add(first.lines)
  for (const { code, read } of others) {
    if (!read.ok) add(read.lines, code)
  }
  if (lines.length > 0) {
    lines.sort((a, b) => a.line - b.line)
    return { ok: false, lines }
  }
  if (!first.ok) throw new RangeError('a read without problems is not ok')
  const byCode = new Map<string, Map<number, StatementRow | NeitherRow>>()
  for (const { code, read } of others) {
    if (!read.ok) throw new RangeError('a read without problems is not ok')
    const byLine = new Map<number, StatementRow | NeitherRow>()
    for (const row of read.rows) byLine.set(row.line, row)
    for (const row of read.neither) byLine.set(row.line, row)
    byCode.set(code, byLine)
  }
  const rows: StatementRow[] = []
  const neither: NeitherRow[] = []
  const readAs = new Map<number, string>()
  const ordered: (StatementRow | NeitherRow)[] = [...first.rows, ...first.neither].sort(
    (a, b) => a.line - b.line,
  )
  for (const item of ordered) {
    if ('amount' in item && also.includes(item.currency)) {
      const replacement = byCode.get(item.currency)?.get(item.line)
      if (replacement === undefined) throw new RangeError('a line is read once')
      if ('amount' in replacement) rows.push(replacement)
      else neither.push(replacement)
      readAs.set(item.line, item.currency)
    } else if ('amount' in item) rows.push(item)
    else neither.push(item)
  }
  return { ok: true, rows, neither, readAs }
}
