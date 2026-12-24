import type { CsvTable } from '@have-fish/core/csv'
import { readStatement } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { assign, type Draft, type Opened, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { mixedColumn, previewOf } from './preview'

const MIXED =
  'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'
const PAID_MIXED =
  'Date,Amount,Description,Spent,Spent in\n2026-07-14,-250.00,Bakery,10.00,EUR\n2026-07-15,-230.00,Ramen,1500,JPY'
const PAID_AND_CURRENCY =
  'Date,Amount,Description,Spent,Spent in,Currency\n2026-07-14,-250.00,Bakery,10.00,EUR,CZK\n2026-07-15,-230.00,Ramen,1500,JPY,EUR'
const FEE_MIXED =
  'Date,Amount,Description,Charge,Charge in\n2026-07-14,-250.00,Bakery,5.00,CZK\n2026-07-15,-230.00,Ramen,1.00,EUR'

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const openedOf = (text: string): Opened => openFile('mixed.csv', bytesOf(text))
const tableOf = (text: string): CsvTable => {
  const opened = openedOf(text)
  if (!('table' in opened)) throw new Error('expected a table')
  return opened.table
}

describe('mixedColumn', () => {
  test('names the Currency column and its codes in the order met', () => {
    expect(mixedColumn(tableOf(MIXED), DRAFT)).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
    })
  })

  test('asks nothing when the Currency column holds one code twice', () => {
    const one =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,CZK'
    expect(mixedColumn(tableOf(one), DRAFT)).toBeNull()
  })

  test('asks nothing when the Currency column holds one code and a blank', () => {
    const blank =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,'
    expect(mixedColumn(tableOf(blank), DRAFT)).toBeNull()
  })

  test('asks when a blank sits between two codes', () => {
    const gap =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,\n2026-07-16,-30.00,Cake,EUR'
    expect(mixedColumn(tableOf(gap), DRAFT)).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
    })
  })

  test('asks nothing when a column holds codes and a word that is no code', () => {
    const unknown =
      'Date,Amount,Description,Kind\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR\n2026-07-16,-30.00,Cake,Card'
    expect(mixedColumn(tableOf(unknown), DRAFT)).toBeNull()
  })

  test('trims and upper-cases the codes it reads', () => {
    const mixed =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee, eur \n2026-07-15,-20.00,Tea,EUR\n2026-07-16,-30.00,Cake,czk'
    expect(mixedColumn(tableOf(mixed), DRAFT)).toEqual({
      column: 'Currency',
      codes: ['EUR', 'CZK'],
    })
  })

  test('picks the first mixed column after a column of one code', () => {
    const later =
      'Date,Amount,Description,Paid in,Got in\n2026-07-14,-10.00,Coffee,CAD,EUR\n2026-07-15,-20.00,Tea,CAD,CZK'
    expect(mixedColumn(tableOf(later), DRAFT)).toEqual({
      column: 'Got in',
      codes: ['EUR', 'CZK'],
    })
  })

  test('picks the first mixed column in header order', () => {
    const first =
      'Date,Amount,Description,Paid in,Got in\n2026-07-14,-10.00,Coffee,CAD,EUR\n2026-07-15,-20.00,Tea,EUR,CZK'
    expect(mixedColumn(tableOf(first), DRAFT)).toEqual({
      column: 'Paid in',
      codes: ['CAD', 'EUR'],
    })
  })

  test('asks nothing for a mixed column with a blank name', () => {
    const unnamed =
      'Date,Amount,Description,\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'
    expect(mixedColumn(tableOf(unnamed), DRAFT)).toBeNull()
  })

  test('asks nothing when that column is mapped as Currency', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, currency: 'Currency' })).toBeNull()
  })

  test('asks when Currency is set back to None', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, currency: null })).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
    })
  })

  test('asks nothing when Keep None has been pressed', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, keepNone: true })).toBeNull()
  })

  test('keeps Keep None when that column is mapped and then None is picked again', () => {
    const mapped = assign({ ...DRAFT, keepNone: true }, 'currency', 'Currency')
    const none = assign(mapped, 'currency', null)
    expect(mixedColumn(tableOf(MIXED), none)).toBeNull()
  })

  test('asks nothing for a paid-in column when Paid there is picked too', () => {
    expect(
      mixedColumn(tableOf(PAID_MIXED), { ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }),
    ).toBeNull()
  })

  test('asks about a paid-in column of several codes when Paid there is at None', () => {
    expect(mixedColumn(tableOf(PAID_MIXED), { ...DRAFT, paidIn: 'Spent in' })).toEqual({
      column: 'Spent in',
      codes: ['EUR', 'JPY'],
    })
  })

  test('asks about a mixed column after skipping the paid-in one', () => {
    expect(
      mixedColumn(tableOf(PAID_AND_CURRENCY), { ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }),
    ).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
    })
  })

  test('asks nothing for a fee-in column when Fee is picked too', () => {
    expect(
      mixedColumn(tableOf(FEE_MIXED), { ...DRAFT, fee: 'Charge', feeIn: 'Charge in' }),
    ).toBeNull()
  })

  test('asks about a fee-in column of several codes when Fee is at None', () => {
    expect(mixedColumn(tableOf(FEE_MIXED), { ...DRAFT, feeIn: 'Charge in' })).toEqual({
      column: 'Charge in',
      codes: ['CZK', 'EUR'],
    })
  })
})

describe('previewOf', () => {
  test('is null for a refused file, with no held currency, and with a column left unmapped', () => {
    const refused = openFile(
      'statement.pdf',
      bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee'),
    )
    expect(previewOf(refused, DRAFT, false, 'CZK')).toBeNull()
    expect(previewOf(openedOf(MIXED), DRAFT, false, null)).toBeNull()
    expect(previewOf(openedOf(MIXED), { date: 'Date', amount: 'Amount' }, false, 'CZK')).toBeNull()
  })

  test('stops on the mixed column while its rows still read as the held currency', () => {
    const preview = previewOf(openedOf(MIXED), DRAFT, false, 'CZK')
    expect(preview?.stop).toBe(copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK'))
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    expect(preview.result.rows).toHaveLength(2)
    expect(preview.result.rows.map((row) => row.currency)).toEqual(['CZK', 'CZK'])
  })

  test('does not stop when the mixed column is mapped as Currency', () => {
    const preview = previewOf(openedOf(MIXED), { ...DRAFT, currency: 'Currency' }, false, 'CZK')
    expect(preview?.stop).toBeNull()
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    expect(preview.result.rows.find((row) => row.description === 'Tea')?.currency).toBe('EUR')
  })

  test('stops beside a left-out row and leaves its count as it was', () => {
    const neither =
      'Date,Amount,Description,Type,Currency\n2026-07-14,12.50,Coffee,OUT,CZK\n2026-07-15,40.00,Gift,IN,EUR\n2026-07-16,5.00,Swap,NEUTRAL,CZK'
    const draft = { ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }
    const preview = previewOf(openedOf(neither), draft, false, 'CZK')
    expect(preview?.stop).not.toBeNull()
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    expect(preview.result.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(preview.result.neither.map((row) => row.description)).toEqual(['Swap'])
  })

  test('counts a code held only by a left-out row', () => {
    const leftOut =
      'Date,Amount,Description,Type,Currency\n2026-07-14,12.50,Coffee,OUT,CZK\n2026-07-15,40.00,Gift,IN,CZK\n2026-07-16,5.00,Swap,NEUTRAL,EUR'
    const draft = { ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }
    const preview = previewOf(openedOf(leftOut), draft, false, 'CZK')
    expect(preview?.stop).toBe(copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK'))
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    expect(preview.result.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(preview.result.neither.map((row) => row.description)).toEqual(['Swap'])
  })

  test('keeps its stop beside an unread row while the result is not ok', () => {
    const unread =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\nsoon,-20.00,Tea,EUR'
    const preview = previewOf(openedOf(unread), DRAFT, false, 'CZK')
    expect(preview?.stop).toBe(copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK'))
    if (preview === null || preview.result.ok) throw new Error('expected an unread preview')
    expect(preview.result.lines).toEqual([{ line: 3, why: 'date', text: 'soon' }])
  })
})

const EACH = [
  'Date,Amount,Currency,Description,Charge,Charge in',
  '2026-07-14,-250.00,CZK,Bakery,,',
  '2026-07-15,-20.00,CAD,Museum,0.50,',
  '2026-07-16,-12.00,EUR,Tram,,',
  '2026-07-17,-30.00,USD,Souvenirs,,',
]

const CAD = account('wise:cad', 'CAD')
const EUR = account('wise:eur', 'EUR')
const JPY = account('wise:jpy', 'JPY')
const USD = account('wise:usd', 'USD')

function eachDraft(withPick = true): Draft {
  return {
    ...DRAFT,
    currency: 'Currency',
    fee: 'Charge',
    feeIn: 'Charge in',
    feeOn: 'top',
    ...(withPick ? { to: { CAD: CAD.id } } : {}),
  }
}

describe('previewOf in each currency', () => {
  test('waits for each currency found with no account picked', () => {
    const opened = openFile('each.csv', bytesOf(EACH.join('\n')))
    const preview = previewOf(opened, eachDraft(), false, 'CZK')

    expect(preview?.waits).toEqual([copy.imports.waits.accounts(['EUR', 'USD'])])
  })

  test('waits for nothing once every currency found has its account', () => {
    const opened = openFile('each.csv', bytesOf(EACH.join('\n')))
    const preview = previewOf(
      opened,
      { ...eachDraft(), to: { CAD: CAD.id, EUR: EUR.id, USD: USD.id } },
      false,
      'CZK',
    )

    expect(preview?.waits).toEqual([])
  })

  test('waits for a currency only a move reaches', () => {
    const opened = openedOf(
      [
        'Date,Amount,Description,Type,Got,Got in',
        '2026-07-14,250.00,Bakery,OUT,,',
        '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
        '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR',
      ].join('\n'),
    )
    const preview = previewOf(
      opened,
      {
        ...DRAFT,
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'IN',
        moveWord: 'NEUTRAL',
        paid: 'Got',
        paidIn: 'Got in',
        to: { CAD: CAD.id },
      },
      false,
      'CZK',
    )

    expect(preview?.waits).toEqual([copy.imports.waits.accounts(['EUR'])])
  })

  test('waits for nothing after Keep None', () => {
    const preview = previewOf(openedOf(MIXED), { ...DRAFT, keepNone: true }, false, 'CZK')

    expect(preview?.stop).toBeNull()
    expect(preview?.waits).toEqual([])
  })

  test('counts each move waiting for its currency', () => {
    const opened = openedOf(
      [
        'Date,Amount,Description,Type,Got,Got in',
        '2026-07-14,250.00,Bakery,OUT,,',
        '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
        '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR',
        '2026-07-18,50.00,To my jar,NEUTRAL,,',
      ].join('\n'),
    )
    const draft: Draft = {
      ...DRAFT,
      direction: 'Type',
      outWord: 'OUT',
      inWord: 'IN',
      moveWord: 'NEUTRAL',
      paid: 'Got',
      paidIn: 'Got in',
      to: { CAD: CAD.id },
    }

    const picked = previewOf(opened, draft, false, 'CZK')
    expect(picked?.waiting).toEqual(['EUR'])
    expect(picked?.movesWaiting).toBe(1)

    const empty = previewOf(opened, { ...draft, to: {} }, false, 'CZK')
    expect(empty?.waiting).toEqual(['CAD', 'EUR'])
    expect(empty?.movesWaiting).toBe(2)
  })

  test('shows the currencies found and the rows written for those picked', () => {
    const opened = openFile('each.csv', bytesOf(EACH.join('\n')))
    const preview = previewOf(opened, eachDraft(), false, 'CZK')

    expect(preview?.found).toEqual(['CAD', 'EUR', 'USD'])
    expect(preview?.byCurrency).toEqual([{ currency: 'CAD', accountId: CAD.id }])
    expect(preview?.written).toEqual(['CZK', 'CAD'])
    expect(preview?.readAs).toEqual(new Map([[3, 'CAD']]))
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    expect(preview.result.rows.find((row) => row.description === 'Museum')?.fee).toEqual({
      amount: '0.50',
      on: 'top',
    })
  })

  test('shows a move picked for a currency only a move reaches', () => {
    const opened = openedOf(
      [
        'Date,Amount,Description,Type,Got,Got in',
        '2026-07-14,250.00,Bakery,OUT,,',
        '2026-07-15,400.00,To my dollars,NEUTRAL,24.00,CAD',
        '2026-07-17,100.00,To my euros,NEUTRAL,4.00,EUR',
      ].join('\n'),
    )
    const preview = previewOf(
      opened,
      {
        ...DRAFT,
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'IN',
        moveWord: 'NEUTRAL',
        paid: 'Got',
        paidIn: 'Got in',
        to: { CAD: CAD.id },
      },
      false,
      'CZK',
    )

    expect(preview?.found).toEqual(['CAD', 'EUR'])
    expect(preview?.byCurrency).toEqual([{ currency: 'CAD', accountId: CAD.id }])
    expect(preview?.written).toEqual(['CZK', 'CAD'])
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    const dollars = preview.result.rows.find((row) => row.description === 'To my dollars')
    expect(dollars?.move).toEqual({ amount: '24.00', currency: 'CAD' })
    const euros = preview.result.neither.find((row) => row.description === 'To my euros')
    expect(euros).toMatchObject({ word: 'EUR', why: 'move' })
  })

  test('keeps the list and its pick when a picked currency makes the file unreadable', () => {
    const lines = [
      EACH[0] ?? '',
      '2026-07-14,-250.00,CZK,Bakery,,',
      '2026-07-18,-1200.50,JPY,Ramen,,',
    ]
    const opened = openFile('each.csv', bytesOf(lines.join('\n')))
    const draft: Draft = { ...eachDraft(), to: { JPY: JPY.id } }
    const preview = previewOf(opened, draft, false, 'CZK')

    expect(preview?.result.ok).toBe(false)
    expect(preview?.byCurrency).toEqual([])
    expect(preview?.written).toEqual(['CZK'])
    expect(preview?.found).toEqual(['JPY'])
  })

  test('reads as before without a currency picked', () => {
    const opened = openFile('each.csv', bytesOf(EACH.join('\n')))
    const preview = previewOf(opened, eachDraft(false), false, 'CZK')

    expect(preview?.byCurrency).toEqual([])
    expect(preview?.written).toEqual(['CZK'])
    expect(preview?.readAs).toEqual(new Map())
    expect(preview?.found).toEqual(['CAD', 'EUR', 'USD'])
    if (opened === null || !('table' in opened) || preview === null) {
      throw new Error('expected an opened table and preview')
    }
    expect(preview.result).toEqual(readStatement(opened.table, preview.mapping, 'CZK'))
  })
})
