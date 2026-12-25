import type { CsvTable } from '@have-fish/core/csv'
import { readStatement } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import { assign, type Draft, type Opened, openFile } from './importing'
import { account, DRAFT } from './importing.fixtures'
import { answered, mixedColumn, previewOf } from './preview'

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

const mixedStop = (column: string, codes: string[], held: string) => ({
  words: copy.imports.mixed.stop(column, codes, held),
  answer: { label: copy.imports.mixed.keep, given: { kind: 'keepNone', held } },
})
const feeStop = (column: string, codes: string[]) => ({
  words: copy.imports.mixed.feeIn(column, codes),
  answer: { label: copy.imports.yes, given: { kind: 'mixedFees', column } },
})

describe('mixedColumn', () => {
  test('names the Currency column and its codes in the order met', () => {
    expect(mixedColumn(tableOf(MIXED), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
  })

  test('asks nothing when the Currency column holds one code twice', () => {
    const one =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,CZK'
    expect(mixedColumn(tableOf(one), DRAFT, 'CZK')).toBeNull()
  })

  test('asks nothing when the Currency column holds one code and a blank', () => {
    const blank =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,'
    expect(mixedColumn(tableOf(blank), DRAFT, 'CZK')).toBeNull()
  })

  test('asks when a blank sits between two codes', () => {
    const gap =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,\n2026-07-16,-30.00,Cake,EUR'
    expect(mixedColumn(tableOf(gap), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
  })

  test('asks nothing when a column holds codes and a word that is no code', () => {
    const unknown =
      'Date,Amount,Description,Kind\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR\n2026-07-16,-30.00,Cake,Card'
    expect(mixedColumn(tableOf(unknown), DRAFT, 'CZK')).toBeNull()
  })

  test('trims and upper-cases the codes it reads', () => {
    const mixed =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee, eur \n2026-07-15,-20.00,Tea,EUR\n2026-07-16,-30.00,Cake,czk'
    expect(mixedColumn(tableOf(mixed), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['EUR', 'CZK'],
      fees: false,
    })
  })

  test('picks the first mixed column after a column of one code', () => {
    const later =
      'Date,Amount,Description,Paid in,Got in\n2026-07-14,-10.00,Coffee,CAD,EUR\n2026-07-15,-20.00,Tea,CAD,CZK'
    expect(mixedColumn(tableOf(later), DRAFT, 'CAD')).toEqual({
      column: 'Got in',
      codes: ['EUR', 'CZK'],
      fees: false,
    })
  })

  test('picks the first mixed column in header order', () => {
    const first =
      'Date,Amount,Description,Paid in,Got in\n2026-07-14,-10.00,Coffee,CAD,EUR\n2026-07-15,-20.00,Tea,EUR,CZK'
    expect(mixedColumn(tableOf(first), DRAFT, 'CZK')).toEqual({
      column: 'Paid in',
      codes: ['CAD', 'EUR'],
      fees: false,
    })
  })

  test('asks nothing for a mixed column with a blank name', () => {
    const unnamed =
      'Date,Amount,Description,\n2026-07-14,-10.00,Coffee,CZK\n2026-07-15,-20.00,Tea,EUR'
    expect(mixedColumn(tableOf(unnamed), DRAFT, 'CZK')).toBeNull()
  })

  test('asks nothing when that column is mapped as Currency', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, currency: 'Currency' }, 'CZK')).toBeNull()
  })

  test('asks when Currency is set back to None', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, currency: null }, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
  })

  test('asks nothing when Keep None has been pressed', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, keepNone: 'CZK' }, 'CZK')).toBeNull()
  })

  test('keeps Keep None when that column is mapped and then None is picked again', () => {
    const mapped = assign({ ...DRAFT, keepNone: 'CZK' }, 'currency', 'Currency')
    const none = assign(mapped, 'currency', null)
    expect(mixedColumn(tableOf(MIXED), none, 'CZK')).toBeNull()
  })

  test('asks nothing for a paid-in column when Target amount is picked too', () => {
    expect(
      mixedColumn(tableOf(PAID_MIXED), { ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }, 'CZK'),
    ).toBeNull()
  })

  test('asks about a paid-in column of several codes when Target amount is at None', () => {
    expect(mixedColumn(tableOf(PAID_MIXED), { ...DRAFT, paidIn: 'Spent in' }, 'CZK')).toEqual({
      column: 'Spent in',
      codes: ['EUR', 'JPY'],
      fees: false,
    })
  })

  test('asks about a mixed column after skipping the paid-in one', () => {
    expect(
      mixedColumn(
        tableOf(PAID_AND_CURRENCY),
        { ...DRAFT, paid: 'Spent', paidIn: 'Spent in' },
        'CZK',
      ),
    ).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
  })

  test('asks about a mixed fee-in column when Fee is also picked', () => {
    expect(
      mixedColumn(tableOf(FEE_MIXED), { ...DRAFT, fee: 'Charge', feeIn: 'Charge in' }, 'CZK'),
    ).toEqual({ column: 'Charge in', codes: ['CZK', 'EUR'], fees: true })
  })

  test('asks about the Fee in column again only when the answer names another column', () => {
    expect(
      mixedColumn(
        tableOf(FEE_MIXED),
        { ...DRAFT, fee: 'Charge', feeIn: 'Charge in', mixedFees: 'Charge in' },
        'CZK',
      ),
    ).toBeNull()
    expect(
      mixedColumn(
        tableOf(FEE_MIXED),
        { ...DRAFT, fee: 'Charge', feeIn: 'Charge in', mixedFees: 'Charge' },
        'CZK',
      ),
    ).toEqual({ column: 'Charge in', codes: ['CZK', 'EUR'], fees: true })
  })

  test('asks about the Fee in column last, after every other column, and Keep None does not answer it', () => {
    const file =
      'Date,Amount,Description,Charge,Charge in,Paid in\n2026-07-14,-250.00,Bakery,5.00,CZK,CZK\n2026-07-15,-230.00,Ramen,1.00,EUR,USD'
    const draft: Draft = { ...DRAFT, fee: 'Charge', feeIn: 'Charge in' }
    expect(mixedColumn(tableOf(file), draft, 'CZK')).toEqual({
      column: 'Paid in',
      codes: ['CZK', 'USD'],
      fees: false,
    })
    expect(mixedColumn(tableOf(file), { ...draft, keepNone: 'CZK' }, 'CZK')).toEqual({
      column: 'Charge in',
      codes: ['CZK', 'EUR'],
      fees: true,
    })
    expect(mixedColumn(tableOf(file), { ...draft, mixedFees: 'Charge in' }, 'CZK')).toEqual({
      column: 'Paid in',
      codes: ['CZK', 'USD'],
      fees: false,
    })
  })

  test('asks nothing for a fee-in column of one code and a blank', () => {
    const one =
      'Date,Amount,Description,Charge,Charge in\n2026-07-14,-10.00,Coffee,0.50,CZK\n2026-07-15,-20.00,Tea,,'
    expect(
      mixedColumn(tableOf(one), { ...DRAFT, fee: 'Charge', feeIn: 'Charge in' }, 'CZK'),
    ).toBeNull()
  })

  test('asks about a fee-in column of several codes when Fee is at None', () => {
    expect(mixedColumn(tableOf(FEE_MIXED), { ...DRAFT, feeIn: 'Charge in' }, 'CZK')).toEqual({
      column: 'Charge in',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
    expect(
      mixedColumn(tableOf(FEE_MIXED), { ...DRAFT, feeIn: 'Charge in', keepNone: 'CZK' }, 'CZK'),
    ).toBeNull()
  })

  test('asks nothing when the file has no code column', () => {
    const july = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee'
    expect(mixedColumn(tableOf(july), DRAFT, 'CZK')).toBeNull()
  })

  test('names one code column not Into’s, one code or several, in the order met', () => {
    const of = (currency: string) =>
      `Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,${currency}`
    expect(mixedColumn(tableOf(of('CZK')), DRAFT, 'CZK')).toBeNull()
    expect(mixedColumn(tableOf(of('EUR')), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['EUR'],
      fees: false,
    })
    const many =
      'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,CZK\n2026-07-15,-1.00,Tea,EUR\n2026-07-16,-2.00,Cake,CZK'
    expect(mixedColumn(tableOf(many), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
    const spaced =
      'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee, eur \n2026-07-15,-1.00,Tea,EUR'
    expect(mixedColumn(tableOf(spaced), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['EUR'],
      fees: false,
    })
  })

  test('skips blanks and asks nothing for a column holding no code or an unknown one', () => {
    const gotIn =
      'Date,Amount,Description,Got in\n2026-07-14,-12.50,Coffee,EUR\n2026-07-15,-1.00,Tea,'
    expect(mixedColumn(tableOf(gotIn), DRAFT, 'CZK')).toEqual({
      column: 'Got in',
      codes: ['EUR'],
      fees: false,
    })
    const blank = 'Date,Amount,Description,Got in\n2026-07-14,-12.50,Coffee,\n2026-07-15,-1.00,Tea,'
    expect(mixedColumn(tableOf(blank), DRAFT, 'CZK')).toBeNull()
    const card =
      'Date,Amount,Description,Kind\n2026-07-14,-12.50,Coffee,EUR\n2026-07-15,-1.00,Tea,Card'
    expect(mixedColumn(tableOf(card), DRAFT, 'CZK')).toBeNull()
    const vnd = 'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,VND'
    expect(mixedColumn(tableOf(vnd), DRAFT, 'CZK')).toBeNull()
  })

  test('asks on a code column only when a code isn’t Into’s', () => {
    const eur = 'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,EUR'
    expect(mixedColumn(tableOf(eur), DRAFT, 'EUR')).toBeNull()
    expect(mixedColumn(tableOf(eur), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['EUR'],
      fees: false,
    })
    expect(mixedColumn(tableOf(MIXED), DRAFT, 'CZK')).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
  })

  test('picks the first code column with a code not Into’s', () => {
    const oneThenEur =
      'Date,Amount,Description,Currency,Got in\n2026-07-14,-12.50,Coffee,CZK,EUR\n2026-07-15,-1.00,Tea,CZK,EUR'
    expect(mixedColumn(tableOf(oneThenEur), DRAFT, 'CZK')).toEqual({
      column: 'Got in',
      codes: ['EUR'],
      fees: false,
    })
    const card =
      'Date,Amount,Description,Card,Currency\n2026-07-14,-12.50,Coffee,EUR,CAD\n2026-07-15,-1.00,Tea,EUR,CZK'
    expect(mixedColumn(tableOf(card), DRAFT, 'CZK')).toEqual({
      column: 'Card',
      codes: ['EUR'],
      fees: false,
    })
  })

  test('skips Target currency and Fee in while their columns are picked, but a kept Target currency counts', () => {
    const file =
      'Date,Amount,Description,Got,Got in,Charge,Charge in\n2026-07-14,-12.50,Coffee,10.00,EUR,0.50,EUR\n2026-07-15,-1.00,Tea,20.00,EUR,1.00,EUR'
    expect(
      mixedColumn(
        tableOf(file),
        { ...DRAFT, paid: 'Got', paidIn: 'Got in', fee: 'Charge', feeIn: 'Charge in' },
        'CZK',
      ),
    ).toBeNull()
    expect(mixedColumn(tableOf(file), { ...DRAFT, paidIn: 'Got in' }, 'CZK')).toEqual({
      column: 'Got in',
      codes: ['EUR'],
      fees: false,
    })
  })

  test('keeps Keep None only for the Into it was given for', () => {
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, keepNone: 'CZK' }, 'CZK')).toBeNull()
    expect(mixedColumn(tableOf(MIXED), { ...DRAFT, keepNone: 'CZK' }, 'EUR')).toEqual({
      column: 'Currency',
      codes: ['CZK', 'EUR'],
      fees: false,
    })
    const eur = 'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,EUR'
    expect(mixedColumn(tableOf(eur), { ...DRAFT, keepNone: 'CZK' }, 'CAD')).toEqual({
      column: 'Currency',
      codes: ['EUR'],
      fees: false,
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
    expect(preview?.stop).toEqual(mixedStop('Currency', ['CZK', 'EUR'], 'CZK'))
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
    expect(preview?.stop).toEqual(mixedStop('Currency', ['CZK', 'EUR'], 'CZK'))
    if (preview === null || !preview.result.ok) throw new Error('expected a readable preview')
    expect(preview.result.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(preview.result.neither.map((row) => row.description)).toEqual(['Swap'])
  })

  test('keeps its stop beside an unread row while the result is not ok', () => {
    const unread =
      'Date,Amount,Description,Currency\n2026-07-14,-10.00,Coffee,CZK\nsoon,-20.00,Tea,EUR'
    const preview = previewOf(openedOf(unread), DRAFT, false, 'CZK')
    expect(preview?.stop).toEqual(mixedStop('Currency', ['CZK', 'EUR'], 'CZK'))
    if (preview === null || preview.result.ok) throw new Error('expected an unread preview')
    expect(preview.result.lines).toEqual([{ line: 3, why: 'date', text: 'soon' }])
  })

  test('builds the Fee in stop and the mixed stop as waits holding currencies open', () => {
    const fee = previewOf(
      openedOf(FEE_MIXED),
      { ...DRAFT, fee: 'Charge', feeIn: 'Charge in', feeOn: 'top' },
      false,
      'CZK',
    )
    expect(fee?.stop).toEqual(feeStop('Charge in', ['CZK', 'EUR']))
    const mixed = previewOf(openedOf(MIXED), DRAFT, false, 'CZK')
    expect(mixed?.stop).toEqual(mixedStop('Currency', ['CZK', 'EUR'], 'CZK'))
  })

  test('stops on one other code and holds Keep None for Into’s currency', () => {
    const eur =
      'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,EUR\n2026-07-15,-1.00,Tea,EUR'
    const preview = previewOf(openedOf(eur), DRAFT, false, 'CZK')
    expect(preview?.stop).toEqual(mixedStop('Currency', ['EUR'], 'CZK'))
    expect(preview?.stop?.answer).toEqual({
      label: copy.imports.mixed.keep,
      given: { kind: 'keepNone', held: 'CZK' },
    })
    const kept = previewOf(openedOf(eur), { ...DRAFT, keepNone: 'CZK' }, false, 'CZK')
    expect(kept?.stop).toBeNull()
    expect(kept?.waits).toEqual([])
    const czk =
      'Date,Amount,Description,Currency\n2026-07-14,-12.50,Coffee,CZK\n2026-07-15,-1.00,Tea,CZK'
    expect(previewOf(openedOf(czk), DRAFT, false, 'CZK')?.stop).toBeNull()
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

    expect(preview?.waits).toEqual([
      { words: copy.imports.waits.accounts(['EUR', 'USD']), answer: null },
    ])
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

    expect(preview?.waits).toEqual([{ words: copy.imports.waits.accounts(['EUR']), answer: null }])
  })

  test('waits for nothing after Keep None', () => {
    const preview = previewOf(openedOf(MIXED), { ...DRAFT, keepNone: 'CZK' }, false, 'CZK')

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

const JULY = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary'
const SIGNED = 'Date,Amount,Description\n2026-07-14,12.50,Coffee\n2026-07-15,40.00,Gift'
const BELOW = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,-3.00,Tea'
const TYPED = 'Date,Amount,Description,Type\n2026-07-14,12.50,Coffee,OUT\n2026-07-15,40.00,Gift,IN'
const SWAP = `${TYPED}\n2026-07-16,5.00,Swap,NEUTRAL`
const TYPE: Draft = { ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }
const EACH_ROWS = [
  'Date,Amount,Currency,Description,Direction,Got,Got in,Charge',
  '2026-07-13,100.00,CAD,Gift,IN,,,',
  '2026-07-14,250.00,CZK,Bakery,OUT,,,',
  '2026-07-15,20.00,CAD,Museum,OUT,15.00,EUR,0.50',
  '2026-07-16,1000.00,CZK,Salary,IN,,,',
  '2026-07-17,12.00,EUR,Tram,OUT,,,',
  '2026-07-18,50.00,EUR,Prize,IN,,,',
].join('\n')

const sideWait = (out: boolean, rows: number, amount = 'Amount') => ({
  words: copy.imports.waits.side(out, rows),
  answer: { label: copy.imports.yes, given: { kind: 'side', amount, out } },
})
const wordWait = (word: string, rows: number, more: number) => ({
  words: copy.imports.waits.word(word, rows, more),
  answer: { label: copy.imports.waits.noMoney(word, rows), given: { kind: 'noMoney', word } },
})

describe('the waits previewOf asks', () => {
  test('asks the yes when every row would be money in', () => {
    expect(previewOf(openedOf(SIGNED), DRAFT, false, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks the yes when every row would be money out and the switch is on', () => {
    expect(previewOf(openedOf(SIGNED), DRAFT, true, 'CZK')?.waits).toEqual([sideWait(true, 2)])
  })

  test('asks nothing when the rows would be money in and money out', () => {
    expect(previewOf(openedOf(JULY), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('asks nothing when the switch is off and every row would be money out', () => {
    const file = 'Date,Amount,Description\n2026-07-14,-3.00,Coffee\n2026-07-15,-4.00,Tea'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('asks the yes when a card file written below zero would be money in', () => {
    expect(previewOf(openedOf(BELOW), DRAFT, true, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks nothing for a card file written below zero with the switch off', () => {
    expect(previewOf(openedOf(BELOW), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('keeps the yes to one side through a flip that leaves it true, and asks again when the side changes', () => {
    const draft: Draft = { ...DRAFT, oneSide: { amount: 'Amount', out: false } }
    expect(previewOf(openedOf(BELOW), draft, true, 'CZK')?.waits).toEqual([])
    expect(previewOf(openedOf(BELOW), draft, false, 'CZK')?.waits).toEqual([])
    expect(previewOf(openedOf(SIGNED), draft, true, 'CZK')?.waits).toEqual([sideWait(true, 2)])
  })

  test('says the one row for a file with one row', () => {
    const file = 'Date,Amount,Description\n2026-07-15,1500,Salary'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([sideWait(false, 1)])
  })

  test('counts only the rows that are not 0.00', () => {
    const file =
      'Date,Amount,Description\n2026-07-14,0.00,Coffee\n2026-07-15,5.00,Tea\n2026-07-16,6.00,Gift'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks nothing when every row is 0.00', () => {
    const file = 'Date,Amount,Description\n2026-07-14,0.00,Coffee'
    expect(previewOf(openedOf(file), DRAFT, false, 'CZK')?.waits).toEqual([])
  })

  test('counts only the rows the status says went through', () => {
    const file =
      'Date,Amount,Description,State\n2026-07-14,-40.00,Coffee,HELD\n2026-07-15,12.50,Gift,DONE\n2026-07-16,8.00,Tea,DONE'
    const draft: Draft = {
      ...DRAFT,
      status: 'State',
      sorts: [
        { word: 'DONE', went: true },
        { word: 'HELD', went: false },
      ],
    }
    expect(previewOf(openedOf(file), draft, false, 'CZK')?.waits).toEqual([sideWait(false, 2)])
  })

  test('asks nothing when the yes names this Amount column and side', () => {
    const draft: Draft = { ...DRAFT, oneSide: { amount: 'Amount', out: false } }
    expect(previewOf(openedOf(SIGNED), draft, false, 'CZK')?.waits).toEqual([])
  })

  test('asks again when another column is picked as Amount, naming it in the yes', () => {
    const file =
      'Date,Amount,Total,Description\n2026-07-14,12.50,13.50,Coffee\n2026-07-15,40.00,41.00,Gift'
    const draft: Draft = {
      ...DRAFT,
      amount: 'Total',
      oneSide: { amount: 'Amount', out: false },
    }
    expect(previewOf(openedOf(file), draft, false, 'CZK')?.waits).toEqual([
      sideWait(false, 2, 'Total'),
    ])
  })

  test('asks again when the switch changes the side the rows read as', () => {
    const draft: Draft = { ...DRAFT, oneSide: { amount: 'Amount', out: false } }
    expect(previewOf(openedOf(SIGNED), draft, true, 'CZK')?.waits).toEqual([sideWait(true, 2)])
  })

  test('asks nothing when In or out gives each amount its side', () => {
    expect(previewOf(openedOf(TYPED), TYPE, false, 'CZK')?.waits).toEqual([])
  })

  test('asks the yes and the accounts line in that order', () => {
    const draft: Draft = { ...DRAFT, currency: 'Currency' }
    expect(previewOf(openedOf(EACH_ROWS), draft, false, 'CZK')?.waits).toEqual([
      sideWait(false, 6),
      { words: copy.imports.waits.accounts(['CAD', 'EUR']), answer: null },
    ])
  })

  test('asks about the first word with no meaning with its row count', () => {
    expect(previewOf(openedOf(SWAP), TYPE, false, 'CZK')?.waits).toEqual([
      wordWait('NEUTRAL', 1, 0),
    ])
  })

  test('asks about a blank word as its own word', () => {
    const file = `${TYPED}\n2026-07-16,5.00,Swap,`
    expect(previewOf(openedOf(file), TYPE, false, 'CZK')?.waits).toEqual([wordWait('', 1, 0)])
  })

  test('counts the words after the first and skips the words said to have moved no money', () => {
    const file = [
      'Date,Amount,Description,Type',
      '2026-07-14,12.50,Coffee,OUT',
      '2026-07-15,40.00,Gift,IN',
      '2026-07-16,5.00,Swap,NEUTRAL',
      '2026-07-17,6.00,Hold,HOLD',
      '2026-07-18,7.00,Swap again,NEUTRAL',
    ].join('\n')
    expect(previewOf(openedOf(file), TYPE, false, 'CZK')?.waits).toEqual([
      wordWait('NEUTRAL', 2, 1),
    ])
    expect(
      previewOf(openedOf(file), { ...TYPE, noMoney: ['NEUTRAL'] }, false, 'CZK')?.waits,
    ).toEqual([wordWait('HOLD', 1, 0)])
  })

  test('groups words without case, spelled as first met', () => {
    const file =
      'Date,Amount,Description,Type\n2026-07-14,5.00,Swap,Neutral\n2026-07-15,6.00,Swap again,NEUTRAL'
    expect(previewOf(openedOf(file), TYPE, false, 'CZK')?.waits).toEqual([
      wordWait('Neutral', 2, 0),
    ])
  })

  test('skips a word said to have moved no money without case', () => {
    expect(
      previewOf(openedOf(SWAP), { ...TYPE, noMoney: ['neutral'] }, false, 'CZK')?.waits,
    ).toEqual([])
  })

  test('does not ask about a word on a row the status left out', () => {
    const file = [
      'Date,Amount,Description,State,Type',
      '2026-07-14,12.50,Coffee,DONE,OUT',
      '2026-07-15,40.00,Gift,DONE,IN',
      '2026-07-16,5.00,Swap,HELD,NEUTRAL',
    ].join('\n')
    const draft: Draft = {
      ...TYPE,
      status: 'State',
      sorts: [
        { word: 'DONE', went: true },
        { word: 'HELD', went: false },
      ],
    }
    expect(previewOf(openedOf(file), draft, false, 'CZK')?.waits).toEqual([])
  })

  test('asks no word when the move word reads the row', () => {
    expect(
      previewOf(openedOf(SWAP), { ...TYPE, moveWord: 'NEUTRAL' }, false, 'CZK')?.waits,
    ).toEqual([])
  })

  test('asks the word wait before the accounts line, and no account for a currency only a left-out row names', () => {
    const file = `${EACH_ROWS}\n2026-07-19,30.00,USD,Souvenirs,NEUTRAL,,,`
    const draft: Draft = { ...DRAFT, currency: 'Currency', ...TYPE, direction: 'Direction' }
    expect(previewOf(openedOf(file), draft, false, 'CZK')?.waits).toEqual([
      wordWait('NEUTRAL', 1, 0),
      { words: copy.imports.waits.accounts(['CAD', 'EUR']), answer: null },
    ])
  })
})

describe('answered', () => {
  test('answered keepNone sets keepNone for the file', () => {
    expect(answered(DRAFT, { kind: 'keepNone', held: 'CZK' })).toEqual({
      ...DRAFT,
      keepNone: 'CZK',
    })
  })

  test('answered mixedFees keeps the column and leaves Keep None unset', () => {
    const next = answered(DRAFT, { kind: 'mixedFees', column: 'Charge in' })
    expect(next).toEqual({ ...DRAFT, mixedFees: 'Charge in' })
    expect(next).not.toHaveProperty('keepNone')
  })

  test('answered side sets the one side with its amount column', () => {
    expect(answered(DRAFT, { kind: 'side', amount: 'Amount', out: false })).toEqual({
      ...DRAFT,
      oneSide: { amount: 'Amount', out: false },
    })
  })

  test('answered noMoney collects each word answered', () => {
    const first = answered(DRAFT, { kind: 'noMoney', word: 'NEUTRAL' })
    expect(answered(first, { kind: 'noMoney', word: 'HOLD' })).toEqual({
      ...DRAFT,
      noMoney: ['NEUTRAL', 'HOLD'],
    })
  })
})
