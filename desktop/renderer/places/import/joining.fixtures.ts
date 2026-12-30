// Test-only: the accounts, transfers, rows and asks the Import joining tests share.

import type { StatementRead, StatementRow } from '@have-fish/core/statement'
import type { ImportKnown } from '../../../shared/commands'
import { account } from './importing.fixtures'
import type { Given, joiningOf } from './joining'
import type { WithinMove } from './within'

export const TODAY = '2026-12-29'
export const NAMED = new Map([
  ['w', 'wise:cad'],
  ['c', 'bank:chequing'],
  ['s', 'bank:savings'],
  ['j', 'wise:jar'],
  ['v', 'visa'],
])

export const into = account('c', 'CAD')
export const fromWise = account('w', 'CAD')

export const W3 = {
  id: '00000000-0000-4000-8000-000000000001',
  accountId: 'w',
  date: '2026-07-03',
  description: 'To L. Example chequing',
}
export const W7 = { ...W3, id: '00000000-0000-4000-8000-000000000002', date: '2026-07-07' }
export const C8 = {
  id: '00000000-0000-4000-8000-000000000005',
  accountId: 'c',
  date: '2026-07-08',
  description: 'To chequing',
}
export const J15 = {
  id: '00000000-0000-4000-8000-00000000000a',
  accountId: 'j',
  date: '2026-07-15',
  description: 'From Wise',
}

export type Preview = NonNullable<Parameters<typeof joiningOf>[1]>
export type Candidate = ImportKnown['transfers'][number]['candidates'][number]

export const rowOf = (
  line: number,
  date: string,
  amount: string,
  description: string,
  fields: Partial<StatementRow> = {},
): StatementRow => ({ line, date, amount, description, currency: 'CAD', ...fields })

export const readOf = (rows: StatementRow[]): StatementRead => ({ ok: true, rows, neither: [] })

export const previewOf = (
  result: StatementRead,
  fields: Partial<Pick<Preview, 'byCurrency' | 'named' | 'owed' | 'within'>> = {},
): Preview => ({
  result,
  byCurrency: fields.byCurrency ?? [],
  named: fields.named ?? NAMED,
  owed: fields.owed ?? new Set<string>(),
  within: fields.within ?? [],
})

export const MOVE_ROW = rowOf(4, '2026-07-14', '-200.00', 'To my jar', {
  move: { amount: '200.00', currency: 'CAD' },
})

export const moveIn = (chosen: string | null): WithinMove => ({
  line: 4,
  date: '2026-07-14',
  amount: '200.00',
  description: 'To my jar',
  currency: 'CAD',
  options: [
    { id: 'j', name: 'wise:jar' },
    { id: 'v', name: 'visa' },
  ],
  chosen,
})

export const listedOf = (...entries: ImportKnown['transfers']): ImportKnown['transfers'] => entries

export const among = (...candidates: Candidate[]): string =>
  candidates.map((candidate) => `${candidate.id}@${candidate.date}`).join(' ')

export const givenOf = (
  line: number,
  id: string | null,
  candidates: Candidate[],
): ReadonlyMap<number, Given> => new Map([[line, { id, among: among(...candidates) }]])

export const CHEQUING = readOf([
  rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
  rowOf(3, '2026-07-07', '-12.00', 'Coffee'),
])
export const TWO = readOf([
  rowOf(2, '2026-07-06', '500.00', 'WISE PAYMENTS'),
  rowOf(3, '2026-07-08', '500.00', 'WISE PAYMENTS'),
])
