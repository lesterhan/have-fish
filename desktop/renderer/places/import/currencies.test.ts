import { readByCurrency } from '@have-fish/core/by-currency'
import type { Mapping } from '@have-fish/core/statement'
import { tableOf } from '@have-fish/core/statement.fixtures'
import { describe, expect, test } from 'vitest'
import { foundIn, pickedFor, pickTo } from './currencies'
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

function foundOf(lines: string[], also: readonly string[] = []): string[] {
  const read = readByCurrency(tableOf(lines.join('\n')), BY, 'CZK', also)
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
      pickedFor(
        { ...DRAFT, currency: 'Currency', to: { CAD: CAD.id, CZK: CZK.id } },
        [CZK, CAD],
        'CZK',
      ),
    ).toEqual(new Map([['CAD', CAD]]))
  })

  test('picks nothing while Currency is None', () => {
    expect(pickedFor({ ...DRAFT, to: { CAD: CAD.id } }, [CZK, CAD], 'CZK')).toEqual(new Map())
  })

  test('picks nothing for an account no longer listed', () => {
    expect(
      pickedFor({ ...DRAFT, currency: 'Currency', to: { CAD: CAD.id } }, [CZK], 'CZK'),
    ).toEqual(new Map())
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
