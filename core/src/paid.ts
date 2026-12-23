// Reading the cells beside a row's amount: its currency codes, what it paid in another currency
// and the fee beside it.

import type { CsvRow } from './csv'
import { fitsCurrency, isValidCurrency } from './currencies'
import { format, parseExact } from './money'
import type { FeeOn, LineProblem, StatementRow } from './statement'

type CodeRead =
  | { kind: 'none' }
  | { kind: 'code'; code: string }
  | { kind: 'problem'; problem: LineProblem }

function readCode(row: CsvRow, at: number | null, held: string): CodeRead {
  if (at === null) return { kind: 'none' }
  const raw = row.cells[at] ?? ''
  const code = raw.trim().toUpperCase()
  if (code === '' || code === held) return { kind: 'none' }
  if (!isValidCurrency(code)) {
    return { kind: 'problem', problem: { line: row.line, why: 'currency', text: raw } }
  }
  return { kind: 'code', code }
}

type PaidRead =
  | { kind: 'none' }
  | { kind: 'paid'; paid: NonNullable<StatementRow['paid']> }
  | { kind: 'problem'; problem: LineProblem }

export function readPaid(
  row: CsvRow,
  at: { amount: number; code: number } | null,
  held: string,
): PaidRead {
  if (at === null) return { kind: 'none' }
  const code = readCode(row, at.code, held)
  if (code.kind === 'problem') return code
  if (code.kind === 'none') return { kind: 'none' }
  const raw = row.cells[at.amount] ?? ''
  const written = parseExact(raw.trim())
  if (written === null || written === 0) {
    return { kind: 'problem', problem: { line: row.line, why: 'amount', text: raw } }
  }
  const value = Math.abs(written)
  if (!fitsCurrency(value, code.code)) {
    return {
      kind: 'problem',
      problem: { line: row.line, why: 'fits', text: raw, currency: code.code },
    }
  }
  return { kind: 'paid', paid: { amount: format(value), currency: code.code } }
}

type FeeRead =
  | { kind: 'none' }
  | { kind: 'fee'; fee: NonNullable<StatementRow['fee']>; cents: number }
  | { kind: 'problem'; problem: LineProblem }
  | { kind: 'leaveOut'; word: string }

export function readFee(
  row: CsvRow,
  at: { amount: number; code: number | null; on: FeeOn },
  held: string,
  amountCents: number,
): FeeRead {
  const raw = row.cells[at.amount] ?? ''
  const trimmed = raw.trim()
  if (trimmed === '') return { kind: 'none' }
  const written = parseExact(trimmed)
  if (written === null) {
    return { kind: 'problem', problem: { line: row.line, why: 'amount', text: raw } }
  }
  if (written === 0) return { kind: 'none' }
  const code = readCode(row, at.code, held)
  if (code.kind === 'problem') return code
  if (code.kind === 'code') return { kind: 'leaveOut', word: code.code }
  const value = Math.abs(written)
  if (!fitsCurrency(value, held)) {
    return { kind: 'problem', problem: { line: row.line, why: 'fits', text: raw } }
  }
  if (at.on === 'part' && value >= -amountCents) {
    return { kind: 'problem', problem: { line: row.line, why: 'fee', text: raw } }
  }
  return { kind: 'fee', fee: { amount: format(value), on: at.on }, cents: value }
}
