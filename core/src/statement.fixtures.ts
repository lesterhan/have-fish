// Test-only: the statement builders the statement tests share, and the readers over them.

import { type CsvTable, readCsv } from './csv'
import {
  type AmountLayout,
  type LineProblem,
  type Mapping,
  readStatement,
  type StatementRead,
  type StatementRow,
} from './statement'

export const tableOf = (text: string): CsvTable => {
  const result = readCsv(text)
  if (!result.ok) throw new Error(`expected a table, got ${result.refusal.why}`)
  return result.table
}

export const OUT: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' } satisfies AmountLayout,
  description: 'Description',
  currency: null,
}

export function readOf(lines: string[], mapping: Mapping = OUT, held = 'CZK'): StatementRead {
  return readStatement(tableOf(lines.join('\n')), mapping, held)
}

export function rowsOf(lines: string[], mapping: Mapping = OUT, held = 'CZK'): StatementRow[] {
  const result = readOf(lines, mapping, held)
  if (!result.ok) throw new Error(`expected rows, got ${result.lines.length} line problems`)
  return result.rows
}

export function problemsOf(lines: string[], mapping: Mapping = OUT, held = 'CZK'): LineProblem[] {
  const result = readOf(lines, mapping, held)
  if (result.ok) throw new Error('expected line problems')
  return result.lines
}
