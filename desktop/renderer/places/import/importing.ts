// The Import place's rules: opening a file, the offers, the mapping, the words for a refusal or a
// line it can't read, and an amount's side.

import { owes } from '@have-fish/core/account-kind'
import { type CsvRefusal, type CsvTable, readCsv } from '@have-fish/core/csv'
import { cents, neg } from '@have-fish/core/money'
import type { LineProblem, Mapping } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'

export type Role = 'date' | 'amount' | 'description' | 'currency'

export type Draft = Partial<Mapping> & { liability?: boolean }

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
export function assign(mapping: Draft, role: 'currency', column: null): Draft
export function assign(mapping: Draft, role: Role, column: string | null): Draft {
  const next = { ...mapping }
  if (column === null) return { ...next, currency: null }
  if (role !== 'date' && next.date === column) delete next.date
  if (role !== 'description' && next.description === column) delete next.description
  if (role !== 'amount' && next.amount?.column === column) delete next.amount
  if (role !== 'currency' && next.currency === column) next.currency = null
  if (role === 'amount') return { ...next, amount: { kind: 'signed', column } }
  return { ...next, [role]: column }
}

export function complete(draft: Draft, liability: boolean): Mapping | null {
  if (draft.date === undefined || draft.amount === undefined || draft.description === undefined) {
    return null
  }
  return {
    date: draft.date,
    amount: { kind: liability ? 'liability' : 'signed', column: draft.amount.column },
    description: draft.description,
    currency: draft.currency ?? null,
  }
}

export function columnsOf(header: readonly string[]): string[] {
  return header.filter((name) => name.trim() !== '')
}

export function sides(amount: string): { out: string | null; in: string | null } {
  if (cents(amount) < 0) return { out: neg(amount), in: null }
  return { out: null, in: amount }
}
