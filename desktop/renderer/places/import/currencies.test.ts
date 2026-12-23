import { readByCurrency } from '@have-fish/core/by-currency'
import type { Mapping } from '@have-fish/core/statement'
import { tableOf } from '@have-fish/core/statement.fixtures'
import { describe, expect, test } from 'vitest'
import { foundIn, listedTo, namesOf, pickedFor, pickTo } from './currencies'
import { account, DRAFT } from './importing.fixtures'

const CZK = account('wise:czk', 'CZK')
const CAD = account('wise:cad', 'CAD')
const EUR = account('wise:eur', 'EUR')

const BY: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: 'Currency',
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}

const MOVES_M: Mapping = {
  date: 'Date',
  amount: {
    kind: 'direction',
    column: 'Amount',
    direction: 'Type',
    outWord: 'OUT',
    inWord: 'IN',
    move: { word: 'NEUTRAL' },
  },
  description: 'Description',
  currency: null,
  paid: { amount: 'Got', currency: 'Got in' },
}

function foundOf(lines: string[], also: readonly string[] = [], mapping = BY): string[] {
  const read = readByCurrency(tableOf(lines.join('\n')), mapping, 'CZK', also)
  if (!read.ok) throw new Error('expected a readable statement')
  return foundIn(read, 'CZK')
}

describe('currencies', () => {
  test('picks the account listed for that currency', () => {
    expect(pickTo(DRAFT, [CZK, CAD], 'CAD', CAD.id)).toEqual({
      ...DRAFT,
      to: { CAD: CAD.id },
    })
  })

  test('clears a currency’s pick and drops to when empty', () => {
    const one = pickTo({ ...DRAFT, to: { CAD: CAD.id, EUR: EUR.id } }, [CZK, CAD, EUR], 'CAD', '')
    expect(one).toEqual({ ...DRAFT, to: { EUR: EUR.id } })
    const none = pickTo(one, [CZK, CAD, EUR], 'EUR', '')
    expect(none).toEqual(DRAFT)
    expect(none).not.toHaveProperty('to')
  })

  test('leaves the draft as it was for an account holding another currency', () => {
    expect(pickTo(DRAFT, [CZK, CAD], 'EUR', CAD.id)).toBe(DRAFT)
  })

  test('leaves the draft as it was for an account not listed', () => {
    expect(pickTo(DRAFT, [CZK], 'CAD', CAD.id)).toBe(DRAFT)
  })

  test("picks only accounts for other currencies than Into's", () => {
    expect(
      pickedFor({ ...DRAFT, currency: 'Currency', to: { CAD: CAD.id, CZK: CZK.id } }, 'CZK'),
    ).toEqual(new Map([['CAD', CAD.id]]))
  })

  test('picks with Currency at None, for the currencies moves reach', () => {
    expect(pickedFor({ ...DRAFT, to: { CAD: CAD.id } }, 'CZK')).toEqual(new Map([['CAD', CAD.id]]))
  })

  test('forgets a pick whose account is gone or holds another currency', () => {
    const two = { ...DRAFT, to: { CAD: CAD.id, EUR: EUR.id } }
    expect(listedTo(two, [CZK, EUR])).toEqual({ ...DRAFT, to: { EUR: EUR.id } })
    const gone = listedTo({ ...DRAFT, to: { CAD: CAD.id } }, [CZK, { ...CAD, currency: 'USD' }])
    expect(gone).toEqual(DRAFT)
    expect(gone).not.toHaveProperty('to')
    expect(listedTo(two, [CZK, CAD, EUR])).toBe(two)
  })

  test("names Into's account, then each picked account's", () => {
    expect(
      namesOf(
        CZK,
        [
          { currency: 'CAD', accountId: CAD.id },
          { currency: 'EUR', accountId: EUR.id },
        ],
        [EUR, CZK, CAD],
      ),
    ).toEqual(['wise:czk', 'wise:cad', 'wise:eur'])
    expect(namesOf(CZK, [], [CZK, CAD])).toEqual(['wise:czk'])
    expect(namesOf(CZK, [{ currency: 'CAD', accountId: CAD.id }], [CZK])).toEqual(['wise:czk'])
  })

  test('lists the currencies a file in one currency moves to', () => {
    expect(
      foundOf(
        [
          'Date,Amount,Description,Type,Got,Got in',
          '2026-07-14,250.00,Bakery,OUT,,',
          '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
          '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR',
        ],
        [],
        MOVES_M,
      ),
    ).toEqual(['CAD', 'EUR'])
  })

  test('finds CAD through the move that reaches it when CAD is picked', () => {
    expect(
      foundOf(
        [
          'Date,Amount,Description,Type,Got,Got in',
          '2026-07-14,250.00,Bakery,OUT,,',
          '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
          '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR',
        ],
        ['CAD'],
        MOVES_M,
      ),
    ).toEqual(['CAD', 'EUR'])
  })

  test('shows no list for a move within the account’s own currency', () => {
    expect(
      foundOf(
        [
          'Date,Amount,Description,Type,Got,Got in',
          '2026-07-14,250.00,Bakery,OUT,,',
          '2026-07-17,50.00,To my savings,NEUTRAL,,',
        ],
        [],
        MOVES_M,
      ),
    ).toEqual([])
  })

  test("shows no list for rows in one currency, even into another currency's account", () => {
    expect(
      foundOf([
        'Date,Amount,Currency,Description,Charge,Charge in',
        '2026-07-15,-20.00,CAD,Museum,,',
        '2026-07-16,-5.00,CAD,Tram,,',
      ]),
    ).toEqual([])
  })

  test('counts Into’s currency for a move left out, not for any other line left out', () => {
    expect(
      foundOf(
        [
          'Date,Amount,Currency,Description,Charge,Charge in,Status',
          '2026-07-15,-20.00,CAD,Museum,,,DONE',
          '2026-07-16,-5.00,CAD,Tram,,,FAILED',
        ],
        [],
        { ...BY, status: { column: 'Status', through: ['DONE'] } },
      ),
    ).toEqual([])
    expect(
      foundOf(
        [
          'Date,Amount,Currency,Description,Type,Got,Got in',
          '2026-07-15,20.00,CAD,Museum,OUT,,',
          '2026-07-16,5.00,CAD,Odd,WHAT,,',
        ],
        [],
        { ...MOVES_M, currency: 'Currency' },
      ),
    ).toEqual([])
    expect(
      foundOf([
        'Date,Amount,Currency,Description,Charge,Charge in',
        '2026-07-15,-20.00,CAD,Museum,,',
        '2026-07-16,-5.00,CZK,Tram,1.00,USD',
      ]),
    ).toEqual([])
    expect(
      foundOf(
        [
          'Date,Amount,Description,Type,Got,Got in',
          '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
        ],
        [],
        MOVES_M,
      ),
    ).toEqual(['CAD'])
  })

  test('lists other currencies as first met, once each', () => {
    expect(
      foundOf(
        [
          'Date,Amount,Currency,Description,Charge,Charge in',
          '2026-07-15,-20.00,CAD,Museum,0.50,EUR',
          '2026-07-14,-250.00,CZK,Bakery,,',
          '2026-07-16,-12.00,EUR,Tram,,',
          '2026-07-17,-30.00,USD,Souvenirs,,',
          '2026-07-18,-5.00,EUR,Tram,,',
        ],
        ['CAD'],
      ),
    ).toEqual(['CAD', 'EUR', 'USD'])
  })
})
