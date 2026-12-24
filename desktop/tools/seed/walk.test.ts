import type { StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { type WalkAccount, type WalkStep, walk } from './walk'

function account(name: string, currency: string, balance: number): WalkAccount {
  return { id: name, name, currency, balance }
}

function row(
  line: number,
  currency: string,
  amount: string,
  date = '2026-03-04',
  description = 'Cedar Cafe',
): StatementRow {
  return { line, date, amount, description, currency }
}

function asksFor(amounts: readonly string[], liability: boolean) {
  const cad = account('wise:cad', 'CAD', 0)
  const rows = amounts.map((amount, i) => row(i + 2, 'CAD', amount))
  const [result] = walk([cad], [{ file: 'wise.csv', account: cad, rows, liability }])
  return result?.asks
}

describe('the walk', () => {
  test('the walk counts repeated, new and other-currency rows from the files', () => {
    const first: StatementRow = {
      line: 2,
      date: '2026-03-04',
      amount: '-12.00',
      description: 'Cedar Cafe',
      currency: 'CAD',
    }
    const fresh: StatementRow = {
      line: 3,
      date: '2026-03-05',
      amount: '-6.50',
      description: 'Harbour Books',
      currency: 'CAD',
    }
    const other: StatementRow = {
      line: 4,
      date: '2026-03-06',
      amount: '-7.25',
      description: 'Cedar Cafe',
      currency: 'EUR',
    }
    const account: WalkAccount = {
      id: 'account-1',
      name: 'bank:chequing',
      currency: 'CAD',
      balance: 0,
    }
    const results = walk(
      [account],
      [
        { file: 'one.csv', account, rows: [first] },
        { file: 'two.csv', account, rows: [first, fresh, other] },
      ],
    )

    expect(results[1]).toMatchObject({ written: 1, skipped: 1, other: 1 })
  })

  test('a step writes each currency into the account of its currency', () => {
    const cad = account('wise:cad', 'CAD', 10_000)
    const eur = account('wise:eur', 'EUR', 20_000)
    const rows = [
      row(2, 'CAD', '-1.00'),
      row(3, 'EUR', '-2.00'),
      row(4, 'CZK', '-3.00'),
      row(5, 'EUR', '-2.00'),
    ]

    const [result] = walk([cad, eur], [{ file: 'wise.csv', account: cad, to: [eur], rows }])

    expect(result).toMatchObject({ written: 3, skipped: 0, other: 1 })
    expect(result?.accounts).toEqual([
      { name: 'wise:cad', currency: 'CAD', balance: 9_900 },
      { name: 'wise:eur', currency: 'EUR', balance: 19_600 },
    ])
  })

  test('a second walk over the same step skips every row already held', () => {
    const cad = account('wise:cad', 'CAD', 10_000)
    const eur = account('wise:eur', 'EUR', 20_000)
    const rows = [
      row(2, 'CAD', '-1.00'),
      row(3, 'EUR', '-2.00'),
      row(4, 'CZK', '-3.00'),
      row(5, 'EUR', '-2.00'),
    ]
    const step: WalkStep = { file: 'wise.csv', account: cad, to: [eur], rows }

    const results = walk([cad, eur], [step, step])

    expect(results[1]).toMatchObject({ written: 0, skipped: 3, other: 1 })
    expect(results[1]?.accounts).toEqual(results[0]?.accounts)
    const eurOnly = rows.filter((one) => one.currency === 'EUR')
    const [eurFirst, both] = walk(
      [cad, eur],
      [
        { file: 'wise.csv', account: eur, rows: eurOnly },
        { file: 'wise.csv', account: cad, to: [eur], rows },
      ],
    )

    expect(eurFirst).toMatchObject({ written: 2, skipped: 0, other: 0 })
    expect(both).toMatchObject({ written: 1, skipped: 2, other: 1 })
  })

  test('a step names accounts in the order its rows first meet their currencies', () => {
    const cad = account('wise:cad', 'CAD', 0)
    const eur = account('wise:eur', 'EUR', 0)
    const czk = account('wise:czk', 'CZK', 0)
    const rows = [row(2, 'CAD', '-1.00'), row(3, 'EUR', '-2.00'), row(4, 'CZK', '-3.00')]

    const [result] = walk(
      [cad, czk, eur],
      [{ file: 'wise.csv', account: cad, to: [czk, eur], rows }],
    )

    expect(result?.accounts.map((one) => one.name)).toEqual(['wise:cad', 'wise:eur', 'wise:czk'])
  })

  test('the walk asks the one-side question as the window does', () => {
    expect(asksFor(['-12.50', '-3.00'], true)).toEqual({ out: true, rows: 2 })
    expect(asksFor(['-12.50', '-3.00'], false)).toBeNull()
    expect(asksFor(['12.50', '3.00'], true)).toEqual({ out: false, rows: 2 })
    expect(asksFor(['12.50', '3.00'], false)).toEqual({ out: false, rows: 2 })
    expect(asksFor(['-5.00', '6.00'], true)).toBeNull()
    expect(asksFor(['0.00', '5.00', '6.00'], false)).toEqual({ out: false, rows: 2 })
  })

  test('a nothing-new step asks nothing', () => {
    const cad = account('wise:cad', 'CAD', 0)
    const rows = [row(2, 'CAD', '-12.50'), row(3, 'CAD', '-3.00')]
    const step: WalkStep = { file: 'wise.csv', account: cad, rows, liability: true }

    const results = walk([cad], [step, step])

    expect(results[0]?.asks).toEqual({ out: true, rows: 2 })
    expect(results[1]).toMatchObject({ written: 0, skipped: 2 })
    expect(results[1]?.asks).toBeNull()
  })
})
