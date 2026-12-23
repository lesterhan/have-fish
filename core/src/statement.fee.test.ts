import { describe, expect, test } from 'vitest'
import type { Mapping } from './statement'
import { OUT, problemsOf, readOf, rowsOf } from './statement.fixtures'

const FEE = ['Date,Amount,Description,Charge,Charge in', '2026-07-14,-61.40,Bakery,0.42,CZK']
const BY_FEE: Mapping = {
  ...OUT,
  fee: { amount: 'Charge', currency: 'Charge in', on: 'top' },
}
const bakery = (charge: string, code: string): string[] => [
  FEE[0] ?? '',
  `2026-07-14,-61.40,Bakery,${charge},${code}`,
]

describe('readStatement with a fee', () => {
  test('reads a fee in the account’s currency on top of the amount', () => {
    expect(rowsOf(FEE, BY_FEE)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-61.40',
        description: 'Bakery',
        currency: 'CZK',
        fee: { amount: '0.42', on: 'top' },
      },
    ])
  })

  test('keeps the amount as read when the fee is part of it', () => {
    const mapping: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: 'Charge in', on: 'part' },
    }
    const row = rowsOf(FEE, mapping)[0]
    expect(row?.amount).toBe('-61.40')
    expect(row?.fee).toEqual({ amount: '0.42', on: 'part' })
  })

  test('reads no fee when none is mapped', () => {
    expect(rowsOf(FEE, OUT)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-61.40',
        description: 'Bakery',
        currency: 'CZK',
      },
    ])
  })

  test('reads no fee from a blank fee cell', () => {
    expect(rowsOf(bakery('', 'CZK'), BY_FEE)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-61.40',
        description: 'Bakery',
        currency: 'CZK',
      },
    ])
  })

  test('reads no fee from a zero fee cell', () => {
    expect(rowsOf(bakery('0.00', 'CZK'), BY_FEE)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-61.40',
        description: 'Bakery',
        currency: 'CZK',
      },
    ])
  })

  test('drops a minus sign from the fee', () => {
    expect(rowsOf(bakery('-0.42', 'CZK'), BY_FEE)[0]?.fee).toEqual({
      amount: '0.42',
      on: 'top',
    })
  })

  test('reads the account’s code from a trimmed, upper-cased fee code', () => {
    expect(rowsOf(bakery('0.42', ' czk '), BY_FEE)[0]?.fee).toEqual({
      amount: '0.42',
      on: 'top',
    })
  })

  test('reads a blank fee code as the account’s', () => {
    expect(rowsOf(bakery('0.42', ''), BY_FEE)[0]?.fee).toEqual({
      amount: '0.42',
      on: 'top',
    })
  })

  test('reads a fee with no code column as the account’s', () => {
    const mapping: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: null, on: 'top' },
    }
    expect(rowsOf(FEE, mapping)[0]?.fee).toEqual({ amount: '0.42', on: 'top' })
  })

  test('leaves out a row whose fee is in a third currency', () => {
    expect(readOf(bakery('0.42', 'EUR'), BY_FEE)).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-14',
          description: 'Bakery',
          word: 'EUR',
          why: 'fee',
        },
      ],
    })
  })

  test('reads no fee and leaves out nothing for a blank fee with another currency', () => {
    expect(readOf(bakery('', 'EUR'), BY_FEE)).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-14',
          amount: '-61.40',
          description: 'Bakery',
          currency: 'CZK',
        },
      ],
      neither: [],
    })
  })

  test('reads no fee and leaves out nothing for a zero fee with another currency', () => {
    expect(readOf(bakery('0.00', 'EUR'), BY_FEE)).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-14',
          amount: '-61.40',
          description: 'Bakery',
          currency: 'CZK',
        },
      ],
      neither: [],
    })
  })

  test('refuses a fee code the app does not know', () => {
    expect(problemsOf(bakery('0.42', 'XYZ'), BY_FEE)).toEqual([
      { line: 2, why: 'currency', text: 'XYZ' },
    ])
  })

  test('refuses a fee that is not an amount', () => {
    expect(problemsOf(bakery('abc', 'CZK'), BY_FEE)).toEqual([
      { line: 2, why: 'amount', text: 'abc' },
    ])
  })

  test('refuses a fee the account’s currency has no cents for', () => {
    expect(
      problemsOf(
        ['Date,Amount,Description,Charge,Charge in', '2026-07-14,-500,Ramen,0.50,JPY'],
        BY_FEE,
        'JPY',
      ),
    ).toEqual([{ line: 2, why: 'fits', text: '0.50' }])
  })

  test('refuses a part-of fee not less than its amount', () => {
    const mapping: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: 'Charge in', on: 'part' },
    }
    expect(problemsOf(bakery('61.40', 'CZK'), mapping)).toEqual([
      { line: 2, why: 'fee', text: '61.40' },
    ])
  })

  test('reads a part-of fee one cent below its amount', () => {
    const mapping: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: 'Charge in', on: 'part' },
    }
    expect(rowsOf(bakery('61.39', 'CZK'), mapping)[0]?.fee).toEqual({
      amount: '61.39',
      on: 'part',
    })
  })

  test('reads a fee above its amount when it is on top', () => {
    expect(rowsOf(bakery('61.40', 'CZK'), BY_FEE)[0]?.fee).toEqual({
      amount: '61.40',
      on: 'top',
    })
  })

  test('reads no fee on money in', () => {
    const lines = [FEE[0] ?? '', '2026-07-15,250.00,Refund,abc,XYZ']
    expect(rowsOf(lines, BY_FEE)).toEqual([
      {
        line: 2,
        date: '2026-07-15',
        amount: '250.00',
        description: 'Refund',
        currency: 'CZK',
      },
    ])
  })

  test('reads no fee on a row in another currency', () => {
    const read = readOf(
      ['Date,Amount,Description,Charge,Charge in,Currency', '2026-07-14,-12.00,Tea,abc,XYZ,EUR'],
      { ...BY_FEE, currency: 'Currency' },
    )
    expect(read).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-14',
          amount: '-12.00',
          description: 'Tea',
          currency: 'EUR',
        },
      ],
      neither: [],
    })
  })

  test('reads no fee on a row left out by its status', () => {
    const read = readOf(
      ['Date,Amount,Description,Charge,Charge in,Status', '2026-07-14,-61.40,Bakery,abc,XYZ,HELD'],
      { ...BY_FEE, status: { column: 'Status', through: ['DONE'] } },
    )
    expect(read).toEqual({
      ok: true,
      rows: [],
      neither: [
        {
          line: 2,
          date: '2026-07-14',
          description: 'Bakery',
          word: 'HELD',
          why: 'status',
        },
      ],
    })
  })

  test('reads the fee beside what the row paid', () => {
    const row = rowsOf(
      [
        'Date,Amount,Description,Spent,Spent in,Charge,Charge in',
        '2026-07-14,-61.40,Bakery,44.20,USD,0.42,CZK',
      ],
      { ...BY_FEE, paid: { amount: 'Spent', currency: 'Spent in' } },
    )[0]
    expect(row?.paid).toEqual({ amount: '44.20', currency: 'USD' })
    expect(row?.fee).toEqual({ amount: '0.42', on: 'top' })
  })

  test('throws when a mapped fee column is missing from the header', () => {
    const mapping: Mapping = {
      ...BY_FEE,
      fee: { amount: 'Charge', currency: 'Code', on: 'top' },
    }
    expect(() => readOf(FEE, mapping)).toThrow(
      new RangeError('a mapped column is not in the header'),
    )
  })
})
