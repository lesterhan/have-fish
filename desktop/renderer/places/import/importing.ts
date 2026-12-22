// The Import place's rules: opening a file, the offers, the mapping and an amount's side.

import { type CsvRefusal, type CsvTable, readCsv } from '@have-fish/core/csv'
import { cents, neg } from '@have-fish/core/money'
import type { Mapping } from '@have-fish/core/statement'
import type { ListedAccount } from '../../../shared/commands'

export type Role = 'date' | 'amount' | 'description' | 'currency'

export type Opened =
  | { file: string; table: CsvTable }
  | { file: string; refusal: CsvRefusal | { why: 'notCsv' } }

export function openFile(file: string, text: string): Opened {
  if (!/\.csv$/i.test(file)) return { file, refusal: { why: 'notCsv' } }
  const read = readCsv(text)
  return read.ok ? { file, table: read.table } : { file, refusal: read.refusal }
}

export function importable(accounts: readonly ListedAccount[]): ListedAccount[] {
  return accounts.filter((account) => account.currency !== null)
}

export function assign(
  mapping: Partial<Mapping>,
  role: Role,
  column: string | null,
): Partial<Mapping> {
  const next = { ...mapping }
  if (column !== null) {
    if (role !== 'date' && next.date === column) delete next.date
    if (role !== 'description' && next.description === column) delete next.description
    if (role !== 'amount' && next.amount?.column === column) delete next.amount
    if (role !== 'currency' && next.currency === column) next.currency = null
  }
  if (role === 'currency') return { ...next, currency: column }
  if (column === null) {
    delete next[role]
    return next
  }
  if (role === 'amount') return { ...next, amount: { kind: 'signed', column } }
  return { ...next, [role]: column }
}

export function complete(mapping: Partial<Mapping>): Mapping | null {
  if (
    mapping.date === undefined ||
    mapping.amount === undefined ||
    mapping.description === undefined
  ) {
    return null
  }
  return {
    date: mapping.date,
    amount: mapping.amount,
    description: mapping.description,
    currency: mapping.currency ?? null,
  }
}

export function columnsOf(header: readonly string[]): string[] {
  return header.filter((name) => name.trim() !== '')
}

export function sides(amount: string): { out: string | null; in: string | null } {
  if (cents(amount) < 0) return { out: neg(amount), in: null }
  return { out: null, in: amount }
}
