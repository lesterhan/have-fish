// The fixtures the statements tests share: mappings, a seeded sandbox, the guide and its files.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type CsvRow, type CsvTable, readCsv } from '@have-fish/core/csv'
import type { Mapping } from '@have-fish/core/statement'
import { seedInto } from './commands'
import type { Where } from './sandbox'
import { aSandbox, at } from './sandbox.fixtures'

export const MAPPINGS = {
  'chequing-1.csv': {
    date: 'date',
    amount: { kind: 'signed', column: 'amount' },
    description: 'description',
    currency: 'currency',
  },
  'chequing-2.csv': {
    date: 'date',
    amount: { kind: 'signed', column: 'amount' },
    description: 'description',
    currency: 'currency',
  },
  'card.csv': {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
  'wise.csv': {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: 'Currency',
  },
  'card-day-first.csv': {
    date: 'Date',
    amount: { kind: 'liability', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
  'card-positive.csv': {
    date: 'transaction_date',
    amount: { kind: 'liability', column: 'amount' },
    description: 'details',
    currency: 'currency',
  },
  'wise-history.csv': {
    date: 'Finished on',
    amount: {
      kind: 'direction',
      column: 'Source amount (after fees)',
      direction: 'Direction',
      outWord: 'OUT',
      inWord: null,
    },
    description: 'Target name',
    currency: 'Source currency',
  },
} as const satisfies Record<string, Mapping>

export function seeded(): Where {
  const where = aSandbox('statements')
  seedInto(where, 'statements', at)
  return where
}

export function inSandbox(where: Where, name: string): string {
  return join(where.root, 'statements', name)
}

export function guideOf(where: Where): string {
  return readFileSync(join(where.root, 'GUIDE.md'), 'utf8')
}

export function fileText(where: Where, name: string): string {
  return readFileSync(inSandbox(where, name), 'utf8')
}

export function tableOf(where: Where, name: string): CsvTable {
  const parsed = readCsv(fileText(where, name))
  if (!parsed.ok) throw new Error(`${name} unreadable`)
  return parsed.table
}

export function cellsOf(table: CsvTable, row: CsvRow): Record<string, string> {
  return Object.fromEntries(table.header.map((h, i) => [h, row.cells[i] ?? '']))
}
