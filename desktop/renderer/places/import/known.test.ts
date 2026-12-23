import type { StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { Bridge, InputOf, Wire } from '../../../shared/commands'
import type { QueryState } from '../../ledger/query'
import { countKnown, type Known, knownQuery, summaryOf } from './known'

const ROWS: StatementRow[] = [
  {
    line: 2,
    date: '2026-07-14',
    amount: '-12.50',
    description: 'Coffee',
    currency: 'CZK',
  },
  {
    line: 3,
    date: '2026-07-15',
    amount: '1500',
    description: 'Salary',
    currency: 'CZK',
  },
  {
    line: 4,
    date: '2026-07-16',
    amount: '-20.00',
    description: 'Tea',
    currency: 'EUR',
  },
]

const ASKED: InputOf<'import.known'> = {
  file: 'july.csv',
  bytes: new Uint8Array(),
  accountId: '00000000-0000-4000-8000-0000000000a1',
  mapping: {
    date: 'Date',
    amount: { kind: 'signed', column: 'Amount' },
    description: 'Description',
    currency: null,
  },
}

describe('known rows in the preview', () => {
  test('counts a known row and a fresh row, leaving another currency out', () => {
    expect(countKnown(ROWS, 'CZK', new Set([2]))).toEqual({ known: 1, fresh: 1 })
  })

  test('counts two known rows and no fresh when both CZK rows are known', () => {
    expect(countKnown(ROWS, 'CZK', new Set([2, 3]))).toEqual({ known: 2, fresh: 0 })
  })

  test('uses the plain summary until main answers', () => {
    expect(summaryOf('july.csv', ROWS, 'CZK', null)).toBe(
      copy.imports.preview.summary('july.csv', 3),
    )
  })

  test('uses the plain summary when no row is known', () => {
    expect(summaryOf('july.csv', ROWS, 'CZK', new Set())).toBe(
      copy.imports.preview.summary('july.csv', 3),
    )
  })

  test('counts the imported rows in the summary', () => {
    expect(summaryOf('july.csv', ROWS, 'CZK', new Set([2]))).toBe(
      copy.imports.preview.someKnown('july.csv', 3, 1),
    )
  })

  test('says nothing is new when every row is known', () => {
    expect(summaryOf('july.csv', ROWS, 'CZK', new Set([2, 3]))).toBe(
      copy.imports.preview.nothingNew('july.csv', 2),
    )
  })

  test('answers with the very input that was asked for, with its lines', async () => {
    const bridge = {
      invoke: async () => ({ ok: true, value: [2] }) as Wire<number[]>,
      onChanged: () => () => {},
    } as unknown as Pick<Bridge, 'invoke' | 'onChanged'>
    const query = knownQuery(bridge)
    let latest: QueryState<Known> = { value: null, failure: null }
    query.subscribe((state) => {
      latest = state
    })

    query.set(ASKED)
    query.show(true)
    await query.caughtUp()

    expect(latest.value?.asked).toBe(ASKED)
    expect(latest.value?.lines).toEqual(new Set([2]))
  })
})
