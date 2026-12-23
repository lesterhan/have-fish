// What the preview shows of an opened file: its rows read through the mapping, and its stop.

import { type ByCurrency, readByCurrency } from '@have-fish/core/by-currency'
import type { CsvTable } from '@have-fish/core/csv'
import { isValidCurrency } from '@have-fish/core/currencies'
import type { Mapping, StatementRead } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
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

export function previewOf(
  opened: Opened | null,
  draft: Draft,
  liability: boolean,
  held: string | null,
  accounts: readonly ListedAccount[] = [],
): {
  file: string
  held: string
  bytes: Uint8Array<ArrayBuffer>
  mapping: Mapping
  result: StatementRead
  stop: string | null
  found: string[]
  also: ListedAccount[]
  written: string[]
  readAs: ReadonlyMap<number, string>
} | null {
  if (opened === null || !('table' in opened)) return null
  if (held === null) return null
  const done = complete(draft, liability)
  if (done === null) return null
  const mixed = mixedColumn(opened.table, draft)
  const picked = pickedFor(draft, accounts, held)
  const read: ByCurrency = readByCurrency(
    opened.table,
    done,
    held,
    [...picked.keys()],
    draft.moveTo?.currency,
  )
  const result: StatementRead = read.ok
    ? { ok: true, rows: read.rows, neither: read.neither }
    : read
  let found: string[]
  const also: ListedAccount[] = []
  const others: string[] = []
  let readAs: ReadonlyMap<number, string> = new Map()
  if (read.ok) {
    found = foundIn(read, held)
    for (const code of found) {
      const account = picked.get(code)
      if (account === undefined) continue
      also.push(account)
      others.push(code)
    }
    readAs = read.readAs
  } else {
    const into = readByCurrency(opened.table, done, held, [], draft.moveTo?.currency)
    found = into.ok ? foundIn(into, held) : []
  }
  return {
    file: opened.file,
    held,
    bytes: opened.bytes,
    mapping: done,
    result,
    stop: mixed === null ? null : copy.imports.mixed.stop(mixed.column, mixed.codes, held),
    found,
    also,
    written: [held, ...others],
    readAs,
  }
}
