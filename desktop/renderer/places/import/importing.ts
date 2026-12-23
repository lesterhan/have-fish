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
  /** Keep None pressed: Currency is None on purpose, for this file. */
  keepNone?: true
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

/** How the amounts read, or null while the in or out column still wants a word. */
function layoutOf(draft: Draft, column: string, liability: boolean): Mapping['amount'] | null {
  const { direction, outWord, inWord } = draft
  if (direction === undefined) return { kind: liability ? 'liability' : 'signed', column }
  if (outWord === undefined || inWord === undefined) return null
  return { kind: 'direction', column, direction, outWord, inWord }
}

export function complete(draft: Draft, liability: boolean): Mapping | null {
  if (draft.date === undefined || draft.amount === undefined || draft.description === undefined) {
    return null
  }
  const amount = layoutOf(draft, draft.amount, liability)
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
  const mine = side === 'out' ? 'outWord' : 'inWord'
  const theirs = side === 'out' ? 'inWord' : 'outWord'
  const next: Draft = { ...draft, [mine]: word }
  if (words.length === 1 && side === 'out') return { ...next, inWord: null }
  if (words.length === 2) {
    const otherWord = words.find((one) => one.toLowerCase() !== word.toLowerCase())
    if (otherWord !== undefined) return { ...next, [theirs]: otherWord }
  }
  if (next[theirs]?.toLowerCase() === word.toLowerCase()) delete next[theirs]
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
