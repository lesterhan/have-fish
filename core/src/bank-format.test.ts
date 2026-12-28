import { describe, expect, test } from 'vitest'
import { columnIn, formatOf, formatsFor, sameLayout } from './bank-format'
import type { CsvTable } from './csv'
import type { BankFormatDoc } from './documents'
import { MANUAL } from './documents.fixtures'
import type { Mapping } from './statement'
import { tableOf } from './statement.fixtures'

const ACCOUNT = '00000000-0000-4000-8000-000000000002'
const OTHER = '00000000-0000-4000-8000-000000000003'

const JULY = tableOf('Date,Amount,Description\n2026-07-14,-12.50,Coffee\n2026-07-15,1500,Salary')
const M: Mapping = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
}

const aFormat = (fields: Partial<BankFormatDoc> = {}): BankFormatDoc => ({
  type: 'bankFormat',
  id: '10000000-0000-4000-8000-000000000001',
  accountId: ACCOUNT,
  header: ['Date', 'Amount', 'Description'],
  date: { kind: 'iso', column: 'Date' },
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
  currency: null,
  status: null,
  paid: null,
  fee: null,
  byCurrency: [],
  deletedAt: null,
  origin: MANUAL,
  ...fields,
})

const table = (header: string, rows: string[]): CsvTable => tableOf([header, ...rows].join('\n'))

describe('sameLayout', () => {
  test('matches a header in another order', () => {
    expect(sameLayout(['Date', 'Amount', 'Description'], ['Description', 'Date', 'Amount'])).toBe(
      true,
    )
  })

  test('matches another case and spacing', () => {
    expect(sameLayout(['Settled on', 'Amount'], ['settled  ON ', 'AMOUNT'])).toBe(true)
  })

  test('leaves out the bracketed part of a name', () => {
    expect(
      sameLayout(['Date', 'Amount (CAD)', 'Description'], ['Date', 'Amount (USD)', 'Description']),
    ).toBe(true)
  })

  test('keeps an extra column another layout', () => {
    expect(
      sameLayout(['Date', 'Amount', 'Description'], ['Date', 'Amount', 'Description', 'Balance']),
    ).toBe(false)
  })

  test('keeps a missing column another layout', () => {
    expect(sameLayout(['Date', 'Amount', 'Description'], ['Date', 'Amount'])).toBe(false)
  })

  test('counts a name met twice twice', () => {
    expect(sameLayout(['Amount (CAD)', 'Amount (USD)', 'Date'], ['Amount', 'Date', 'Date'])).toBe(
      false,
    )
  })

  test('ignores a blank name', () => {
    expect(
      sameLayout(['Date', 'Amount', 'Description', ''], ['Date', 'Amount', 'Description']),
    ).toBe(true)
  })

  test('leaves out each bracketed part and keeps the words between them', () => {
    expect(sameLayout(['Date', 'Paid (CAD) out (net)'], ['Date', 'Paid'])).toBe(false)
  })
})

describe('columnIn', () => {
  test('names the column in the file spelling', () => {
    expect(
      columnIn(['Date', 'Amount (CAD)', 'Description'], 'Amount (CAD)', [
        'Date',
        'Amount (USD)',
        'Description',
      ]),
    ).toBe('Amount (USD)')
  })

  test('keeps two same-key columns in their own places whatever the order', () => {
    const format = ['Date', 'Amount (CAD)', 'Amount (USD)', 'Description']
    const file = ['Date', 'Amount (USD)', 'Amount (CAD)', 'Description']
    expect(columnIn(format, 'Amount (CAD)', file)).toBe('Amount (CAD)')
    expect(columnIn(format, 'Amount (USD)', file)).toBe('Amount (USD)')
  })

  test('finds a column by its own name ignoring case and spaces', () => {
    expect(
      columnIn(['Amount (CAD)', 'Amount (USD)'], 'Amount (CAD)', ['amount (cad)', 'AMOUNT (USD)']),
    ).toBe('amount (cad)')
  })

  test('asks the one of two same-key columns whose bracket changed', () => {
    const format = ['Amount (CAD)', 'Amount (USD)', 'Date']
    const file = ['Amount (USD)', 'Amount (EUR)', 'Date']
    expect(columnIn(format, 'Amount (USD)', file)).toBe('Amount (USD)')
    expect(columnIn(format, 'Amount (CAD)', file)).toBeNull()
  })

  test('leaves two same-key columns whose brackets both changed to pick', () => {
    expect(
      columnIn(['Amount (CAD)', 'Amount (USD)', 'Date'], 'Amount (USD)', [
        'Amount (EUR)',
        'Amount (GBP)',
        'Date',
      ]),
    ).toBeNull()
  })

  test('asks the second of two same-spelling columns', () => {
    const format = ['Date', 'Amount', 'amount', 'Description', 'Got in']
    const file = ['Date', 'Amount', 'Amount (x)', 'Description', 'Got in']
    expect(columnIn(format, 'Amount', file)).toBe('Amount')
    expect(columnIn(format, 'amount', file)).toBeNull()
  })

  test('leaves a column to pick when the file writes its spelling twice', () => {
    expect(
      columnIn(['Date', 'Amount (x)', 'Amount (y)'], 'Amount (x)', [
        'Date',
        'AMOUNT (x)',
        'amount(x)',
      ]),
    ).toBeNull()
  })

  test('places no two of a format’s columns on one file column', () => {
    const pairs: [string[], string[]][] = [
      [
        ['Date', 'Amount (CAD)', 'Description'],
        ['Date', 'Amount (USD)', 'Description'],
      ],
      [
        ['Date', 'Amount (CAD)', 'Amount (USD)', 'Description'],
        ['Date', 'Amount (USD)', 'Amount (CAD)', 'Description'],
      ],
      [
        ['Amount (CAD)', 'Amount (USD)'],
        ['amount (cad)', 'AMOUNT (USD)'],
      ],
      [
        ['Amount (CAD)', 'Amount (USD)', 'Date'],
        ['Amount (USD)', 'Amount (EUR)', 'Date'],
      ],
      [
        ['Amount (CAD)', 'Amount (USD)', 'Date'],
        ['Amount (EUR)', 'Amount (GBP)', 'Date'],
      ],
      [
        ['Date', 'Amount', 'amount', 'Description', 'Got in'],
        ['Date', 'Amount', 'Amount (x)', 'Description', 'Got in'],
      ],
      [
        ['Date', 'Amount (x)', 'Amount (y)'],
        ['Date', 'AMOUNT (x)', 'amount(x)'],
      ],
    ]
    for (const [format, file] of pairs) {
      const placed = format
        .map((column) => columnIn(format, column, file))
        .filter((name): name is string => name !== null)
      expect(new Set(placed).size, format.join(',')).toBe(placed.length)
    }
  })
})

describe('formatsFor', () => {
  test('lists the live formats of the same layout in the order given', () => {
    const live = aFormat({ header: ['Date', 'Amount', 'Description'] })
    const tombstoned = aFormat({
      id: OTHER,
      deletedAt: 10,
      header: ['Date', 'Amount', 'Description'],
    })
    const other = aFormat({ id: OTHER, header: ['Date', 'Amount'] })
    expect(formatsFor(['Date', 'Amount', 'Description'], [live, tombstoned, other])).toEqual([live])
  })
})

describe('formatOf', () => {
  test('reads a signed mapping into a format of the table', () => {
    expect(formatOf(JULY, M, [], ['CZK'], null)).toEqual({
      header: ['Date', 'Amount', 'Description'],
      date: { kind: 'iso', column: 'Date' },
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
      status: null,
      paid: null,
      fee: null,
      byCurrency: [],
    })
  })

  test('reads a liability mapping by its kind', () => {
    const mapping: Mapping = { ...M, amount: { kind: 'liability', column: 'Amount' } }
    expect(formatOf(JULY, mapping, [], ['CZK'], null).amount).toEqual({
      kind: 'liability',
      column: 'Amount',
    })
  })

  test('reads a direction mapping and the words its column left out', () => {
    const source = table('Date,Amount,Way,Description', [
      '2026-07-14,-1.00,SENT,Coffee',
      '2026-07-15,2.00,GOT,Salary',
      '2026-07-16,-3.00,SWAP,Bank',
      '2026-07-17,-4.00,SENT,Tea',
      '2026-07-18,-5.00,HELD,Coffee',
    ])
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        move: { word: 'SWAP' },
      },
      description: 'Description',
      currency: null,
    }
    expect(formatOf(source, mapping, [], ['CZK'], null).amount).toEqual({
      kind: 'direction',
      column: 'Amount',
      direction: 'Way',
      outWord: 'SENT',
      inWord: 'GOT',
      moveWord: 'SWAP',
      leftOut: ['HELD'],
    })
  })

  test('keeps an old direction word this file does not hold', () => {
    const source = table('Date,Amount,Way,Description', [
      '2026-07-14,-1.00,SENT,Coffee',
      '2026-07-15,2.00,GOT,Salary',
      '2026-07-16,-3.00,SWAP,Bank',
    ])
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        move: { word: 'SWAP' },
      },
      description: 'Description',
      currency: null,
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: 'SWAP',
        leftOut: ['HELD'],
      },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).amount).toMatchObject({ leftOut: ['HELD'] })
  })

  test('lets this file’s answer win over the old left-out word', () => {
    const source = table('Date,Amount,Way,Description', [
      '2026-07-14,-1.00,SENT,Coffee',
      '2026-07-15,2.00,HELD,Salary',
    ])
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'HELD',
      },
      description: 'Description',
      currency: null,
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: null,
        leftOut: ['HELD'],
      },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).amount).toMatchObject({
      inWord: 'HELD',
      leftOut: [],
    })
  })

  test('reads old direction words only from the same column key', () => {
    const source = table('Date,Amount,Way,Description', [
      '2026-07-14,-1.00,SENT,Coffee',
      '2026-07-15,2.00,BACK,Salary',
    ])
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
      },
      description: 'Description',
      currency: null,
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Type', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: null,
        leftOut: ['HELD'],
      },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).amount).toMatchObject({
      leftOut: ['BACK'],
    })
  })

  test('merges a status column’s words with the old format’s', () => {
    const source = table('Date,Amount,Description,State', [
      '2026-07-14,-1.00,Coffee,DONE',
      '2026-07-15,-2.00,Tea,PENDING',
    ])
    const mapping: Mapping = {
      ...M,
      status: { column: 'State', through: ['DONE'] },
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Description', 'State'],
      status: { column: 'State', through: ['DONE'], leftOut: ['VOID'] },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).status).toEqual({
      column: 'State',
      through: ['DONE'],
      leftOut: ['PENDING', 'VOID'],
    })
  })

  test('keeps an old status word that went through and is absent this month', () => {
    const source = table('Date,Amount,Description,State', [
      '2026-07-14,-1.00,Coffee,DONE',
      '2026-07-15,-2.00,Tea,PENDING',
    ])
    const mapping: Mapping = {
      ...M,
      status: { column: 'State', through: ['DONE'] },
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Description', 'State'],
      status: { column: 'State', through: ['DONE', 'CLEARED'], leftOut: [] },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).status).toEqual({
      column: 'State',
      through: ['DONE', 'CLEARED'],
      leftOut: ['PENDING'],
    })
  })

  test('keeps one status word in this file’s spelling', () => {
    const source = table('Date,Amount,Description,State', ['2026-07-14,-1.00,Coffee,DONE'])
    const mapping: Mapping = {
      ...M,
      status: { column: 'State', through: ['DONE'] },
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Description', 'State'],
      status: { column: 'State', through: ['Done'], leftOut: [] },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).status).toEqual({
      column: 'State',
      through: ['DONE'],
      leftOut: [],
    })
  })

  test('keeps an old move word absent this month', () => {
    const source = table('Date,Amount,Way,Description', [
      '2026-07-14,-1.00,SENT,Coffee',
      '2026-07-15,2.00,GOT,Salary',
      '2026-07-16,-3.00,BACK,Tea',
    ])
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
      },
      description: 'Description',
      currency: null,
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: 'SWAP',
        leftOut: [],
      },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).amount).toMatchObject({
      moveWord: 'SWAP',
      leftOut: ['BACK'],
    })
  })

  test('keeps an old in word absent this month when the column has one word', () => {
    const source = table('Date,Amount,Way,Description', ['2026-07-14,-1.00,SENT,Coffee'])
    const mapping: Mapping = {
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: null,
      },
      description: 'Description',
      currency: null,
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Way', 'Description'],
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: null,
        leftOut: [],
      },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).amount).toMatchObject({ inWord: 'GOT' })
  })

  test('ignores old status words when the old column cannot be placed', () => {
    const source = table('Date,Amount,Description,State (c),State (d)', [
      '2026-07-14,-1.00,Coffee,DONE,',
    ])
    const mapping: Mapping = {
      ...M,
      status: { column: 'State (c)', through: [] },
    }
    const old = aFormat({
      header: ['Date', 'Amount', 'Description', 'State (a)', 'State (b)'],
      status: { column: 'State (a)', through: [], leftOut: ['VOID'] },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).status).toEqual({
      column: 'State (c)',
      through: [],
      leftOut: ['DONE'],
    })
  })

  test('keeps no words of an old column when another is picked', () => {
    const source = table('Date,Amount,Way,Type,Description', [
      '2026-07-14,-1.00,SENT,OUT,Coffee',
      '2026-07-15,2.00,HELD,IN,Salary',
    ])
    const mapping: Mapping = {
      ...M,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'IN',
      },
    }
    const old = aFormat({
      header: source.header,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Way',
        outWord: 'SENT',
        inWord: 'GOT',
        moveWord: 'SWAP',
        leftOut: ['VOID'],
      },
    })
    expect(formatOf(source, mapping, [], ['CZK'], old).amount).toMatchObject({
      direction: 'Type',
      moveWord: null,
      leftOut: [],
    })
  })

  test('keeps no status words of an old column when another is picked', () => {
    const source = table('Date,Amount,Way,Type,Description', [
      '2026-07-14,-1.00,SENT,OUT,Coffee',
      '2026-07-15,2.00,HELD,IN,Salary',
    ])
    const old = aFormat({
      header: source.header,
      status: { column: 'Way', through: ['SENT'], leftOut: ['VOID'] },
    })
    const mapping: Mapping = { ...M, status: { column: 'Type', through: ['OUT'] } }
    expect(formatOf(source, mapping, [], ['CZK'], old).status).toEqual({
      column: 'Type',
      through: ['OUT'],
      leftOut: ['IN'],
    })
  })

  test('copies the mapping’s paid and fee columns as given', () => {
    const source = table('Date,Amount,Description,Got,Got in,Fee', [
      '2026-07-14,-1.00,Coffee,1.00,EUR,0.10',
    ])
    const mapping: Mapping = {
      ...M,
      paid: { amount: 'Got', currency: 'Got in' },
      fee: { amount: 'Fee', currency: null, on: 'top' },
    }
    expect(formatOf(source, mapping, [], ['CZK'], null)).toMatchObject({
      paid: { amount: 'Got', currency: 'Got in' },
      fee: { amount: 'Fee', currency: null, on: 'top' },
    })
  })

  test('keeps an old currency’s account this month’s file didn’t hold', () => {
    const old = aFormat({
      byCurrency: [
        { currency: 'EUR', accountId: OTHER },
        { currency: 'CZK', accountId: ACCOUNT },
      ],
    })
    expect(
      formatOf(JULY, M, [{ currency: 'EUR', accountId: OTHER }], ['CAD', 'EUR'], old).byCurrency,
    ).toEqual([
      { currency: 'EUR', accountId: OTHER },
      { currency: 'CZK', accountId: ACCOUNT },
    ])
  })
})
