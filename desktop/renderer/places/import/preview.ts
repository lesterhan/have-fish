// What the preview shows of an opened file: its rows read through the mapping, and its stop.

import type { CsvTable } from '@have-fish/core/csv'
import { isValidCurrency } from '@have-fish/core/currencies'
import { type Mapping, readStatement } from '@have-fish/core/statement'
import { copy } from '../../../copy'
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
): {
  file: string
  held: string
  bytes: Uint8Array<ArrayBuffer>
  mapping: Mapping
  result: ReturnType<typeof readStatement>
  stop: string | null
} | null {
  if (opened === null || !('table' in opened)) return null
  if (held === null) return null
  const done = complete(draft, liability)
  if (done === null) return null
  const mixed = mixedColumn(opened.table, draft)
  return {
    file: opened.file,
    held,
    bytes: opened.bytes,
    mapping: done,
    result: readStatement(opened.table, done, held, draft.moveTo?.currency),
    stop: mixed === null ? null : copy.imports.mixed.stop(mixed.column, mixed.codes, held),
  }
}
