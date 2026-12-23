// The Import place's rules: opening a file, the offers, the mapping, the words for a refusal or a
// line it can't read, an amount's side, the opened import's line and which load failure it says.

import { owes } from '@have-fish/core/account-kind'
import { type CsvRefusal, type CsvTable, readCsv } from '@have-fish/core/csv'
import { cents, neg } from '@have-fish/core/money'
import type {
  FeeOn,
  LineProblem,
  Mapping,
  NeitherRow,
  StatementRow,
  StatusWords,
} from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ListedAccount, ListedImport, WireFailure } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'

export type Role =
  | 'date'
  | 'amount'
  | 'paid'
  | 'paidIn'
  | 'description'
  | 'fee'
  | 'feeIn'
  | 'currency'
  | 'direction'
  | 'status'

/** The roles whose column can be set back to None. */
export type NoneRole = 'currency' | 'direction' | 'status' | 'paid' | 'paidIn' | 'fee' | 'feeIn'

export type Draft = Partial<Omit<Mapping, 'amount' | 'status' | 'paid' | 'fee'>> & {
  amount?: string
  /** The column of what a row paid in another currency. */
  paid?: string
  /** The column of that amount's currency code. */
  paidIn?: string
  /** The fee's column. */
  fee?: string
  /** The fee's currency code's column. */
  feeIn?: string
  /** On top of the amount or part of it; unset until picked. */
  feeOn?: FeeOn
  liability?: boolean
  direction?: string
  outWord?: string
  inWord?: string | null
  /** The in or out column's word for a move. */
  moveWord?: string
  /** The account a move goes to, and its currency. */
  moveTo?: { account: string; currency: string }
  status?: string
  /** The status column's words to sort, in the order met; none past MAX_WORDS. */
  sorts?: readonly StatusSort[]
  /** Keep None pressed: Currency is None on purpose, for this file. */
  keepNone?: true
  /** The account picked for each other currency, by its code. */
  to?: Readonly<Record<string, string>>
}

/** A status word as first written, and whether it means it went through; null until sorted. */
export type StatusSort = { word: string; went: boolean | null }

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
      return copy.imports.lines.fits(problem.line, problem.text, problem.currency ?? held)
    case 'currency':
      return copy.imports.lines.currency(problem.line, problem.text)
    case 'fee':
      return copy.imports.lines.fee(problem.line, problem.text)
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
export function assign(mapping: Draft, role: NoneRole, column: null): Draft
export function assign(mapping: Draft, role: Role, column: string | null): Draft {
  const next = { ...mapping }
  if (column === null) {
    if (role === 'direction') {
      delete next.direction
      delete next.outWord
      delete next.inWord
      delete next.moveWord
      delete next.moveTo
      return next
    }
    if (role === 'status') {
      delete next.status
      delete next.sorts
      return next
    }
    if (role === 'paid') {
      delete next.paid
      return next
    }
    if (role === 'paidIn') {
      delete next.paidIn
      return next
    }
    if (role === 'fee') {
      delete next.fee
      delete next.feeOn
      return next
    }
    if (role === 'feeIn') {
      delete next.feeIn
      return next
    }
    return { ...next, currency: null }
  }
  if (role !== 'date' && next.date === column) delete next.date
  if (role !== 'description' && next.description === column) delete next.description
  if (role !== 'amount' && next.amount === column) delete next.amount
  if (role !== 'paid' && next.paid === column) delete next.paid
  if (role !== 'paidIn' && next.paidIn === column) delete next.paidIn
  if (role !== 'fee' && next.fee === column) {
    delete next.fee
    delete next.feeOn
  }
  if (role !== 'feeIn' && next.feeIn === column) delete next.feeIn
  if (role !== 'currency' && next.currency === column) next.currency = null
  if (role !== 'direction' && next.direction === column) {
    delete next.direction
    delete next.outWord
    delete next.inWord
    delete next.moveWord
    delete next.moveTo
  }
  if (role !== 'status' && next.status === column) {
    delete next.status
    delete next.sorts
  }
  if (role === 'direction' && next.direction !== undefined && next.direction !== column) {
    delete next.outWord
    delete next.inWord
    delete next.moveWord
    delete next.moveTo
  }
  if (role === 'status' && next.status !== undefined && next.status !== column) delete next.sorts
  return { ...next, [role]: column }
}

/** How the amounts read, or null while the in or out column still wants a word. */
function layoutOf(draft: Draft, column: string, liability: boolean): Mapping['amount'] | null {
  const { direction, outWord, inWord, moveWord, moveTo } = draft
  if (direction === undefined) return { kind: liability ? 'liability' : 'signed', column }
  if (outWord === undefined || inWord === undefined) return null
  if (moveWord === undefined) return { kind: 'direction', column, direction, outWord, inWord }
  if (moveTo === undefined) return null
  return {
    kind: 'direction',
    column,
    direction,
    outWord,
    inWord,
    move: { word: moveWord, account: moveTo.account },
  }
}

/** The draft with a move going to that account; unchanged for an id not listed. */
export function pickMoveTo(draft: Draft, accounts: readonly ListedAccount[], id: string): Draft {
  const account = accounts.find((one) => one.id === id)
  if (account === undefined || account.currency === null) return draft
  return { ...draft, moveTo: { account: id, currency: account.currency } }
}

/** The draft, its other account forgotten once that account isn't listed. */
export function listedMoveTo(draft: Draft, accounts: readonly ListedAccount[]): Draft {
  const account = draft.moveTo?.account
  if (account === undefined || accounts.some((one) => one.id === account)) return draft
  const next = { ...draft }
  delete next.moveTo
  return next
}

/** The draft once Into is that account: a move can't go to it, so its other is forgotten. */
export function intoAccount(draft: Draft, id: string): Draft {
  if (draft.moveTo?.account !== id) return draft
  const next = { ...draft }
  delete next.moveTo
  return next
}

/** The status words that went through, or null while one is unsorted. */
function statusOf(draft: Draft): StatusWords | undefined | null {
  if (draft.status === undefined) return undefined
  if (draft.sorts === undefined) return null
  if (draft.sorts.some((sort) => sort.went === null)) return null
  return {
    column: draft.status,
    through: draft.sorts.filter((sort) => sort.went === true).map((sort) => sort.word),
  }
}

/** What a row paid, from both its columns; with either at None, nothing. */
function paidOf(draft: Draft): Mapping['paid'] {
  return draft.paid !== undefined && draft.paidIn !== undefined
    ? { amount: draft.paid, currency: draft.paidIn }
    : undefined
}

/** The fee to read, or null while its answer is not picked. */
function feeOf(draft: Draft): Mapping['fee'] | null {
  if (draft.fee === undefined) return undefined
  if (draft.feeOn === undefined) return null
  return { amount: draft.fee, currency: draft.feeIn ?? null, on: draft.feeOn }
}

export function complete(draft: Draft, liability: boolean): Mapping | null {
  if (draft.date === undefined || draft.amount === undefined || draft.description === undefined) {
    return null
  }
  const amount = layoutOf(draft, draft.amount, liability)
  if (amount === null) return null
  const status = statusOf(draft)
  if (status === null) return null
  const paid = paidOf(draft)
  const fee = feeOf(draft)
  if (fee === null) return null
  const base: Mapping = {
    date: draft.date,
    amount,
    description: draft.description,
    currency: draft.currency ?? null,
  }
  return {
    ...base,
    ...(status === undefined ? {} : { status }),
    ...(paid === undefined ? {} : { paid }),
    ...(fee === undefined ? {} : { fee }),
  }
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
