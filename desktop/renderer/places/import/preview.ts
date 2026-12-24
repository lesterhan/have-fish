// What the preview shows of an opened file: its rows read through the mapping, its stop and its
// waits.

import { type ByCurrency, readByCurrency } from '@have-fish/core/by-currency'
import type { CsvTable } from '@have-fish/core/csv'
import { isValidCurrency } from '@have-fish/core/currencies'
import { cents } from '@have-fish/core/money'
import type { Mapping, NeitherRow, StatementRead } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import { foundIn, pickedFor } from './currencies'
import type { Group } from './fields'
import { columnsOf, complete, type Draft, type Opened } from './importing'

export type Answer =
  | { kind: 'keepNone' }
  | { kind: 'side'; amount: string; out: boolean }
  | { kind: 'noMoney'; word: string }

export type Wait = {
  words: string
  answer: { label: string; given: Answer } | null
  group: Group | null
}

export function mixedColumn(
  table: CsvTable,
  draft: Draft,
): { column: string; codes: string[] } | null {
  if (typeof draft.currency === 'string' || draft.keepNone === true) return null
  for (const column of columnsOf(table.header)) {
    if (draft.paid !== undefined && column === draft.paidIn) continue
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

/** The draft with the answer a button under the rows gave, for this file alone. */
export function answered(draft: Draft, given: Answer): Draft {
  switch (given.kind) {
    case 'keepNone':
      return { ...draft, keepNone: true }
    case 'side':
      return { ...draft, oneSide: { amount: given.amount, out: given.out } }
    case 'noMoney':
      return { ...draft, noMoney: [...(draft.noMoney ?? []), given.word] }
  }
}

/** The yes to a file whose rows would all read as one side, or null when nothing asks. */
function sideWait(
  result: Extract<StatementRead, { ok: true }>,
  column: string,
  liability: boolean,
  draft: Draft,
): Wait | null {
  const amounts = result.rows.map((row) => cents(row.amount)).filter((amount) => amount !== 0)
  if (amounts.length === 0) return null
  const out = amounts.every((amount) => amount < 0)
  const into = amounts.every((amount) => amount > 0)
  if (!into && !(out && liability)) return null
  if (draft.oneSide?.amount === column && draft.oneSide.out === out) return null
  return {
    words: copy.imports.waits.side(out, amounts.length),
    answer: {
      label: copy.imports.waits.sideYes,
      given: { kind: 'side', amount: column, out },
    },
    group: 'direction',
  }
}

/** The first word in the in or out column still to read, with how many wait after it. */
function wordWait(result: Extract<StatementRead, { ok: true }>, draft: Draft): Wait | null {
  const grouped = new Map<string, { word: string; rows: number }>()
  for (const row of result.neither) {
    if (row.why !== 'direction') continue
    const key = row.word.toLowerCase()
    const found = grouped.get(key)
    if (found === undefined) grouped.set(key, { word: row.word, rows: 1 })
    else found.rows += 1
  }
  const said = new Set((draft.noMoney ?? []).map((word) => word.toLowerCase()))
  const words = [...grouped.values()].filter(({ word }) => !said.has(word.toLowerCase()))
  const first = words[0]
  if (first === undefined) return null
  return {
    words: copy.imports.waits.word(first.word, first.rows, words.length - 1),
    answer: {
      label: copy.imports.waits.noMoney(first.rows),
      given: { kind: 'noMoney', word: first.word },
    },
    group: 'direction',
  }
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
  waits: Wait[]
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
  const waits: Wait[] = []
  if (result.ok) {
    if (done.amount.kind === 'direction') {
      const word = wordWait(result, draft)
      if (word !== null) waits.push(word)
    } else {
      const side = sideWait(result, done.amount.column, done.amount.kind === 'liability', draft)
      if (side !== null) waits.push(side)
    }
  }
  if (waiting.length > 0) {
    waits.push({ words: copy.imports.waits.accounts(waiting), answer: null, group: null })
  }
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
