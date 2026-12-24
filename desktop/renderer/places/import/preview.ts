// What the preview shows of an opened file: its rows read through the mapping, and its stop.

import { type ByCurrency, readByCurrency } from '@have-fish/core/by-currency'
import type { CsvTable } from '@have-fish/core/csv'
import { isValidCurrency } from '@have-fish/core/currencies'
import type { Mapping, NeitherRow, StatementRead } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import { foundIn, pickedFor } from './currencies'
import { columnsOf, complete, type Draft, type Opened } from './importing'

export function mixedColumn(
  table: CsvTable,
  draft: Draft,
): { column: string; codes: string[] } | null {
  if (typeof draft.currency === 'string' || draft.keepNone === true) return null
  for (const column of columnsOf(table.header)) {
    if (draft.paid !== undefined && column === draft.paidIn) continue
    if (draft.fee !== undefined && column === draft.feeIn) continue
    const at = table.header.indexOf(column)
    const codes: string[] = []
    let known = true
    for (const row of table.rows) {
      const trimmed = (row.cells[at] ?? '').trim()
      if (trimmed === '') continue
      const code = trimmed.toUpperCase()
      if (!isValidCurrency(code)) {
        known = false
        break
      }
      if (!codes.includes(code)) codes.push(code)
    }
    if (known && codes.length >= 2) return { column, codes }
  }
  return null
}

/** Whether a left-out line is a move to a currency with no account picked. */
export function movesToNoAccount(
  row: NeitherRow,
  readAs: ReadonlyMap<number, string>,
  held: string,
): boolean {
  return row.why === 'move' && row.word !== (readAs.get(row.line) ?? held)
}

export function previewOf(
  opened: Opened | null,
  draft: Draft,
  liability: boolean,
  held: string | null,
): {
  file: string
  held: string
  bytes: Uint8Array<ArrayBuffer>
  mapping: Mapping
  result: StatementRead
  stop: string | null
  found: string[]
  byCurrency: { currency: string; accountId: string }[]
  written: string[]
  waiting: string[]
  waits: string[]
  movesWaiting: number
  readAs: ReadonlyMap<number, string>
} | null {
  if (opened === null || !('table' in opened)) return null
  if (held === null) return null
  const done = complete(draft, liability)
  if (done === null) return null
  const mixed = mixedColumn(opened.table, draft)
  const picked = pickedFor(draft, held)
  const read: ByCurrency = readByCurrency(opened.table, done, held, [...picked.keys()])
  const result: StatementRead = read.ok
    ? { ok: true, rows: read.rows, neither: read.neither }
    : read
  let found: string[]
  const byCurrency: { currency: string; accountId: string }[] = []
  let readAs: ReadonlyMap<number, string> = new Map()
  if (read.ok) {
    found = foundIn(read, held)
    for (const code of found) {
      const accountId = picked.get(code)
      if (accountId === undefined) continue
      byCurrency.push({ currency: code, accountId })
    }
    readAs = read.readAs
  } else {
    const into = readByCurrency(opened.table, done, held, [])
    found = into.ok ? foundIn(into, held) : []
  }
  const waiting = found.filter((code) => !byCurrency.some((entry) => entry.currency === code))
  const waits = waiting.length === 0 ? [] : [copy.imports.waits.accounts(waiting)]
  const movesWaiting = result.ok
    ? result.neither.filter((row) => movesToNoAccount(row, readAs, held)).length
    : 0
  return {
    file: opened.file,
    held,
    bytes: opened.bytes,
    mapping: done,
    result,
    stop: mixed === null ? null : copy.imports.mixed.stop(mixed.column, mixed.codes, held),
    found,
    byCurrency,
    written: [held, ...byCurrency.map((entry) => entry.currency)],
    waiting,
    waits,
    movesWaiting,
    readAs,
  }
}
