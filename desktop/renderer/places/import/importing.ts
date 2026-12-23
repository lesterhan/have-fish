// The Import place's rules: opening a file, the offers, the mapping, the words for a refusal or a
// line it can't read, an amount's side, the opened import's line and which load failure it says.

import { owes } from '@have-fish/core/account-kind'
import { type CsvRefusal, type CsvTable, readCsv } from '@have-fish/core/csv'
import { cents, neg } from '@have-fish/core/money'
import type { LineProblem, Mapping, NeitherRow, StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ListedAccount, ListedImport, WireFailure } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'

export type Role = 'date' | 'amount' | 'description' | 'currency' | 'direction'

export type Draft = Partial<Omit<Mapping, 'amount'>> & {
  amount?: string
  liability?: boolean
  direction?: string
  outWord?: string
  inWord?: string | null
}

export type Opened =
  | { file: string; table: CsvTable; bytes: Uint8Array<ArrayBuffer> }
  | {
      file: string
      refusal: CsvRefusal | { why: 'notCsv' } | { why: 'encoding' }
    }

export function openFile(file: string, bytes: Uint8Array<ArrayBuffer>): Opened {
  if (!/\.csv$/i.test(file)) return { file, refusal: { why: 'notCsv' } }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { file, refusal: { why: 'encoding' } }
  }
  const read = readCsv(text)
  return read.ok ? { file, table: read.table, bytes } : { file, refusal: read.refusal }
}

/** Whether `opened` is still the table whose bytes are those sent. */
export function stillOpen(opened: Opened | null, bytes: Uint8Array<ArrayBuffer>): boolean {
  return opened !== null && 'table' in opened && opened.bytes === bytes
}

export function importable(accounts: readonly ListedAccount[]): ListedAccount[] {
  return accounts.filter((account) => account.currency !== null)
}

export function refusalWords(opened: Opened): string | null {
  if (!('refusal' in opened)) return null
  const { file, refusal } = opened
  switch (refusal.why) {
    case 'notCsv':
      return copy.imports.drop.notCsv(file)
    case 'encoding':
      return copy.imports.drop.encoding(file)
    case 'empty':
      return copy.imports.drop.empty(file)
    case 'tooFew':
      return copy.imports.drop.tooFew(file)
    case 'repeated':
      return copy.imports.drop.repeated(file, refusal.name)
    case 'quote':
      return copy.imports.drop.quote(file, refusal.line)
    case 'ragged':
      return copy.imports.drop.ragged(file, refusal.line, refusal.cells, refusal.columns)
  }
}

export function problemWords(problem: LineProblem, held: string): string {
  switch (problem.why) {
    case 'date':
      return copy.imports.lines.date(problem.line, problem.text)
    case 'amount':
      return copy.imports.lines.amount(problem.line, problem.text)
    case 'fits':
      return copy.imports.lines.fits(problem.line, problem.text, held)
  }
}

export function asLiability(draft: Draft, account: ListedAccount | null): boolean {
  if (draft.liability !== undefined) return draft.liability
  return account !== null && owes(account.kind)
}

export function byHand(draft: Draft, on: boolean, account: ListedAccount | null): Draft {
  const next = { ...draft }
  delete next.liability
  if (on === asLiability(next, account)) return next
  return { ...draft, liability: on }
}

export function assign(mapping: Draft, role: Role, column: string): Draft
export function assign(mapping: Draft, role: 'currency' | 'direction', column: null): Draft
export function assign(mapping: Draft, role: Role, column: string | null): Draft {
  const next = { ...mapping }
  if (column === null) {
    if (role === 'direction') {
      delete next.direction
      delete next.outWord
      delete next.inWord
      return next
    }
    return { ...next, currency: null }
  }
  if (role !== 'date' && next.date === column) delete next.date
  if (role !== 'description' && next.description === column) delete next.description
  if (role !== 'amount' && next.amount === column) delete next.amount
  if (role !== 'currency' && next.currency === column) next.currency = null
  if (role !== 'direction' && next.direction === column) {
    delete next.direction
    delete next.outWord
    delete next.inWord
  }
  if (role === 'direction' && next.direction !== undefined && next.direction !== column) {
    delete next.outWord
    delete next.inWord
  }
  return { ...next, [role]: column }
}

export function complete(draft: Draft, liability: boolean): Mapping | null {
  if (draft.date === undefined || draft.amount === undefined || draft.description === undefined) {
    return null
  }
  const amount =
    draft.direction !== undefined
      ? draft.outWord === undefined || draft.inWord === undefined
        ? null
        : {
            kind: 'direction' as const,
            column: draft.amount,
            direction: draft.direction,
            outWord: draft.outWord,
            inWord: draft.inWord,
          }
      : { kind: liability ? ('liability' as const) : ('signed' as const), column: draft.amount }
  if (amount === null) return null
  return {
    date: draft.date,
    amount,
    description: draft.description,
    currency: draft.currency ?? null,
  }
}

/** The most different words an in or out column offers: past them it is not one. */
export const MAX_WORDS = 12

export function wordsOf(table: CsvTable, column: string): string[] {
  const at = table.header.indexOf(column)
  if (at === -1) return []
  const words = new Map<string, string>()
  for (const row of table.rows) {
    const trimmed = (row.cells[at] ?? '').trim()
    if (trimmed === '') continue
    const key = trimmed.toLowerCase()
    if (words.has(key)) continue
    if (words.size >= MAX_WORDS) break
    words.set(key, trimmed)
  }
  return [...words.values()]
}

export function chooseWord(
  draft: Draft,
  side: 'out' | 'in',
  word: string,
  words: readonly string[],
): Draft {
  const next = { ...draft }
  const other = side === 'out' ? 'in' : 'out'
  if (words.length === 1 && side === 'out') {
    next.outWord = word
    next.inWord = null
    return next
  }
  if (words.length === 2) {
    const otherWord = words.find((one) => one.toLowerCase() !== word.toLowerCase())
    if (side === 'out') next.outWord = word
    else next.inWord = word
    if (otherWord !== undefined) {
      if (other === 'out') next.outWord = otherWord
      else next.inWord = otherWord
    }
    return next
  }
  const held = side === 'out' ? next.inWord : next.outWord
  if (
    words.length > 2 &&
    held !== undefined &&
    held !== null &&
    held.toLowerCase() === word.toLowerCase()
  ) {
    if (other === 'out') delete next.outWord
    else delete next.inWord
  }
  if (side === 'out') next.outWord = word
  else next.inWord = word
  return next
}

export function inLineOrder(
  rows: readonly StatementRow[],
  neither: readonly NeitherRow[],
): (StatementRow | NeitherRow)[] {
  return [...rows, ...neither].sort((a, b) => a.line - b.line)
}

export function columnsOf(header: readonly string[]): string[] {
  return header.filter((name) => name.trim() !== '')
}

export function sides(amount: string): { out: string | null; in: string | null } {
  if (cents(amount) < 0) return { out: neg(amount), in: null }
  return { out: null, in: amount }
}

/** What an import has left to sort: its count, or nothing left at 0. */
export function leftWords(left: number): string {
  return left > 0 ? copy.imports.list.left(left) : copy.imports.list.sorted
}

/** The opened import's line: its account, or the words for one not here yet, then what is left. */
export function openedLine(item: Pick<ListedImport, 'account' | 'left'>): string {
  return copy.imports.opened.line(item.account ?? copy.imports.list.noAccount, leftWords(item.left))
}

/** Why Import couldn't load: the list's failure, else the rows' while an import is open. */
export function loadWords(
  listed: WireFailure | null,
  rows: WireFailure | null,
  opened: boolean,
): string | null {
  const failure = listed ?? (opened ? rows : null)
  return failure === null ? null : wordsFor(failure)
}
