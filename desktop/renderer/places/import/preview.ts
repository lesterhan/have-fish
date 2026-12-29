// What the preview shows of an opened file: its rows read through the mapping, its stop and its
// waits.

import { type ByCurrency, readByCurrency } from '@have-fish/core/by-currency'
import type { CsvTable } from '@have-fish/core/csv'
import { isValidCurrency } from '@have-fish/core/currencies'
import { cents } from '@have-fish/core/money'
import {
  type Mapping,
  type NeitherRow,
  rowsToCut,
  type StatementRead,
  type StatementRow,
  stopsImport,
} from '@have-fish/core/statement'
import { copy } from '../../../copy'
import { money } from '../../format'
import { foundIn, pickedFor } from './currencies'
import { columnsOf, complete, type Draft, type Opened } from './importing'

export type Reply =
  | { kind: 'keepNone'; held: string }
  | { kind: 'mixedFees'; column: string }
  | { kind: 'side'; amount: string; out: boolean }
  | { kind: 'noMoney'; word: string }
  | { kind: 'mostlyIn'; amount: string; liability: boolean }

export type Answer = Reply | { kind: 'movedTo'; line: number; accountId: string }

export type Wait = {
  words: string
  answer: { label: string; given: Reply } | null
  /** Only taking rows out of the file answers it: no button and no picker. */
  inFile?: true
}

export type Mixed = { column: string; codes: string[]; fees: boolean }

/** The reason a button answers next: the stop or the first wait, when it has a button. */
export function askOf(stop: Wait | null, waits: readonly Wait[]): Wait | null {
  const next = stop ?? waits[0]
  return next !== undefined && next.answer !== null ? next : null
}

/** The codes a column holds, once each in the order met, when every cell is a known code. */
function codesOf(table: CsvTable, column: string): string[] | null {
  const at = table.header.indexOf(column)
  if (at === -1) return null
  const codes: string[] = []
  for (const row of table.rows) {
    const trimmed = (row.cells[at] ?? '').trim()
    if (trimmed === '') continue
    const code = trimmed.toUpperCase()
    if (!isValidCurrency(code)) return null
    if (!codes.includes(code)) codes.push(code)
  }
  return codes.length > 0 ? codes : null
}

/** The check both step 3 and the rows read: a code column with a code not Into's, or Fee in's. */
export function mixedColumn(table: CsvTable, draft: Draft, held: string): Mixed | null {
  if (typeof draft.currency === 'string') return null
  if (draft.keepNone !== held) {
    for (const column of columnsOf(table.header)) {
      if (draft.paid !== undefined && column === draft.paidIn) continue
      if (draft.fee !== undefined && column === draft.feeIn) continue
      const codes = codesOf(table, column)
      if (codes?.some((code) => code !== held)) return { column, codes, fees: false }
    }
  }
  if (draft.fee !== undefined && draft.feeIn !== undefined && draft.mixedFees !== draft.feeIn) {
    const codes = codesOf(table, draft.feeIn)
    if (codes !== null && codes.length >= 2) return { column: draft.feeIn, codes, fees: true }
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
      return { ...draft, keepNone: given.held }
    case 'mixedFees':
      return { ...draft, mixedFees: given.column }
    case 'side':
      return { ...draft, oneSide: { amount: given.amount, out: given.out } }
    case 'noMoney':
      return { ...draft, noMoney: [...(draft.noMoney ?? []), given.word] }
    case 'mostlyIn':
      return { ...draft, mostlyIn: { amount: given.amount, liability: given.liability } }
    case 'movedTo':
      return {
        ...draft,
        movedTo: { ...draft.movedTo, [given.line]: given.accountId },
      }
  }
}

/** The stop that wins alone: the mixed stop, or the Fee in column's own question. */
function stopWait(mixed: Mixed, held: string): Wait {
  if (mixed.fees) {
    return {
      words: copy.imports.mixed.feeIn(mixed.column, mixed.codes),
      answer: {
        label: copy.imports.yes,
        given: { kind: 'mixedFees', column: mixed.column },
      },
    }
  }
  return {
    words: copy.imports.mixed.stop(mixed.column, mixed.codes, held),
    answer: { label: copy.imports.mixed.keep, given: { kind: 'keepNone', held } },
  }
}

type Sides = { above: number; below: number; first: StatementRow | undefined }

/** How many rows not 0.00 are above zero and below, and the first above. */
function sidesOf(rows: readonly StatementRow[]): Sides {
  let above = 0
  let below = 0
  let first: StatementRow | undefined
  for (const row of rows) {
    const amount = cents(row.amount)
    if (amount === 0) continue
    if (amount > 0) {
      above += 1
      first ??= row
    } else {
      below += 1
    }
  }
  return { above, below, first }
}

/** The yes to a file whose rows would all read as one side, or null when nothing asks. */
function sideWait(sides: Sides, column: string, liability: boolean, draft: Draft): Wait | null {
  const rows = sides.above + sides.below
  if (rows === 0) return null
  const out = sides.above === 0
  const into = sides.below === 0
  if (!into && !(out && liability)) return null
  if (draft.oneSide?.amount === column && draft.oneSide.out === out) return null
  return {
    words: copy.imports.waits.side(out, rows),
    answer: {
      label: copy.imports.yes,
      given: { kind: 'side', amount: column, out },
    },
  }
}

/** The yes to a card's or a loan's rows on both sides, at least as many money in as out. */
function mostlyInWait(sides: Sides, column: string, liability: boolean, draft: Draft): Wait | null {
  const { above, below, first } = sides
  if (first === undefined || below === 0 || above < below) return null
  const yes = draft.mostlyIn
  if (yes !== undefined && yes.amount === column && yes.liability === liability) return null
  return {
    words: copy.imports.waits.mostlyIn(
      above,
      above + below,
      first.description,
      money(first.amount, first.currency, { code: true }),
    ),
    answer: {
      label: copy.imports.yes,
      given: { kind: 'mostlyIn', amount: column, liability },
    },
  }
}

function saidOf(draft: Draft): Set<string> {
  return new Set((draft.noMoney ?? []).map((word) => word.toLowerCase()))
}

/** Whether a left-out line holds the import: a move waiting, a row that stops it, a word unsaid. */
function holds(
  row: NeitherRow,
  readAs: ReadonlyMap<number, string>,
  held: string,
  said: ReadonlySet<string>,
): boolean {
  return (
    movesToNoAccount(row, readAs, held) ||
    stopsImport(row) ||
    (row.why === 'direction' && !said.has(row.word.toLowerCase()))
  )
}

/** The first word in the in or out column still to read, with how many wait after it. */
function wordWait(
  result: Extract<StatementRead, { ok: true }>,
  said: ReadonlySet<string>,
): Wait | null {
  const grouped = new Map<string, { word: string; rows: number }>()
  for (const row of result.neither) {
    if (row.why !== 'direction') continue
    const key = row.word.toLowerCase()
    const found = grouped.get(key)
    if (found === undefined) grouped.set(key, { word: row.word, rows: 1 })
    else found.rows += 1
  }
  const words = [...grouped.values()].filter(({ word }) => !said.has(word.toLowerCase()))
  const first = words[0]
  if (first === undefined) return null
  return {
    words: copy.imports.waits.word(first.word, first.rows, words.length - 1),
    answer: {
      label: copy.imports.waits.noMoney(first.word, first.rows),
      given: { kind: 'noMoney', word: first.word },
    },
  }
}

/** The line naming the rows to cut out of the file, highest first, or null when none stops. */
function cutWait(neither: readonly NeitherRow[]): Wait | null {
  const rows = rowsToCut(neither)
  if (rows.length === 0) return null
  return { words: copy.imports.stops(rows), answer: null, inFile: true }
}

/** The preview; owing is Into being a card or a loan, which can ask about mostly money in. */
export function previewOf(
  opened: Opened | null,
  draft: Draft,
  liability: boolean,
  held: string | null,
  owing = false,
): {
  file: string
  held: string
  bytes: Uint8Array<ArrayBuffer>
  mapping: Mapping
  result: StatementRead
  stop: Wait | null
  found: string[]
  byCurrency: { currency: string; accountId: string }[]
  written: string[]
  waiting: string[]
  waits: Wait[]
  holding: ReadonlySet<number>
  readAs: ReadonlyMap<number, string>
} | null {
  if (opened === null || !('table' in opened)) return null
  if (held === null) return null
  const done = complete(draft, liability)
  if (done === null) return null
  const mixed = mixedColumn(opened.table, draft, held)
  const picked = pickedFor(draft, held)
  const said = saidOf(draft)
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
      const word = wordWait(result, said)
      if (word !== null) waits.push(word)
    } else {
      const column = done.amount.column
      const switched = done.amount.kind === 'liability'
      const sides = sidesOf(result.rows)
      const side =
        sideWait(sides, column, switched, draft) ??
        (owing ? mostlyInWait(sides, column, switched, draft) : null)
      if (side !== null) waits.push(side)
    }
  }
  if (waiting.length > 0) {
    waits.push({ words: copy.imports.waits.accounts(waiting), answer: null })
  }
  const cut = result.ok ? cutWait(result.neither) : null
  if (cut !== null) waits.push(cut)
  const holding = result.ok
    ? new Set(result.neither.filter((row) => holds(row, readAs, held, said)).map((row) => row.line))
    : new Set<number>()
  return {
    file: opened.file,
    held,
    bytes: opened.bytes,
    mapping: done,
    result,
    stop: mixed === null ? null : stopWait(mixed, held),
    found,
    byCurrency,
    written: [held, ...byCurrency.map((entry) => entry.currency)],
    waiting,
    waits,
    holding,
    readAs,
  }
}
