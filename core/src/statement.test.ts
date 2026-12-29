import { describe, expect, test } from 'vitest'
import { type Mapping, type NeitherRow, readStatement, rowsToCut, stopsImport } from './statement'
import { OUT, problemsOf, readOf, rowsOf, tableOf } from './statement.fixtures'

const OWED: Mapping = {
  ...OUT,
  amount: { kind: 'liability', column: 'Amount' },
}

const TYPED = [
  'Date,Amount,Description,Type',
  '2026-07-14,12.50,Coffee,OUT',
  '2026-07-15,40.00,Gift,IN',
]
const NEUTRAL = '2026-07-16,5.00,Swap,NEUTRAL'
const BY_WORD: Mapping = {
  ...OUT,
  amount: {
    kind: 'direction',
    column: 'Amount',
    direction: 'Type',
    outWord: 'OUT',
    inWord: 'IN',
  },
}

const STATUS = [
  'Date,Amount,Description,Status',
  '2026-07-14,-12.50,Coffee,DONE',
  '2026-07-15,-40.00,Lamp,HELD',
]
const BY_STATUS: Mapping = { ...OUT, status: { column: 'Status', through: ['DONE'] } }

const COMMA = ['Date,Amount,Description', '2026-07-14,-12.50,Coffee']

describe('readStatement', () => {
  test('reads a row whose amount is below zero as money out', () => {
    expect(rowsOf(COMMA)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-12.50',
        description: 'Coffee',
        currency: 'CZK',
      },
    ])
  })

  test('reads a row whose amount is above zero as money in', () => {
    expect(rowsOf(['Date,Amount,Description', '2026-07-15,1500,Salary'])[0]?.amount).toBe('1500.00')
  })

  test('finds each mapped column by name wherever it stands', () => {
    expect(rowsOf(['Description,Date,Amount', 'Coffee,2026-07-14,-12.50'])).toEqual(rowsOf(COMMA))
  })

  test('throws when a mapped column is missing from the header', () => {
    expect(() =>
      readStatement(tableOf('Date,Total,Description\n2026-07-14,-1,a'), OUT, 'CZK'),
    ).toThrow(new RangeError('a mapped column is not in the header'))
  })

  test('reads a slash date as a calendar date', () => {
    expect(rowsOf(['Date,Amount,Description', '2026/07/14,-12.50,Coffee'])[0]?.date).toBe(
      '2026-07-14',
    )
  })

  test('keeps the written date of a date with a time, whatever the zone', () => {
    for (const date of ['2026-07-14 09:30:00', '2026-07-14T23:30:00Z']) {
      expect(rowsOf(['Date,Amount,Description', `${date},-12.50,Coffee`])[0]?.date).toBe(
        '2026-07-14',
      )
    }
  })

  test('refuses a day-first date on its line', () => {
    for (const date of ['14/07/2026', '12/09/2026']) {
      expect(problemsOf(['Date,Amount,Description', `${date},-12.50,Coffee`])).toEqual([
        { line: 2, why: 'date', text: date },
      ])
    }
  })

  test('refuses a day that is not on the calendar', () => {
    expect(problemsOf(['Date,Amount,Description', '2026-02-30,-12.50,Coffee'])).toEqual([
      { line: 2, why: 'date', text: '2026-02-30' },
    ])
  })

  test('refuses typed-date shorthands', () => {
    for (const date of ['t', '07-14']) {
      expect(problemsOf(['Date,Amount,Description', `${date},-12.50,Coffee`])).toEqual([
        { line: 2, why: 'date', text: date },
      ])
    }
  })

  test('refuses an amount with thousands separators and an empty amount', () => {
    for (const amount of ['1,234.56', '']) {
      expect(problemsOf(['Date,Amount,Description', `2026-07-14,"${amount}",Coffee`])).toEqual([
        { line: 2, why: 'amount', text: amount },
      ])
    }
  })

  test('refuses an amount past the cent', () => {
    expect(problemsOf(['Date,Amount,Description', '2026-07-14,12.505,Coffee'])).toEqual([
      { line: 2, why: 'amount', text: '12.505' },
    ])
  })

  test('refuses an amount with cents in a whole-currency account and formats one without', () => {
    expect(
      problemsOf(['Date,Amount,Description', '2026-07-14,1500.50,Coffee'], OUT, 'JPY'),
    ).toEqual([{ line: 2, why: 'fits', text: '1500.50' }])
    expect(
      rowsOf(['Date,Amount,Description', '2026-07-14,1500,Coffee'], OUT, 'JPY')[0]?.amount,
    ).toBe('1500.00')
  })

  test('lists every unreadable line in order and returns no rows', () => {
    expect(
      problemsOf([
        'Date,Amount,Description',
        '2026-07-14,-1,a',
        'bad,-2,b',
        '2026-07-16,-3,c',
        'bad,-4,d',
        '2026-07-18,-5,e',
      ]),
    ).toEqual([
      { line: 3, why: 'date', text: 'bad' },
      { line: 5, why: 'date', text: 'bad' },
    ])
  })

  test('trims the date, amount and description it reads', () => {
    expect(rowsOf(['Date,Amount,Description', ' 2026-07-14,  -12.50 , Coffee '])[0]).toEqual({
      line: 2,
      date: '2026-07-14',
      amount: '-12.50',
      description: 'Coffee',
      currency: 'CZK',
    })
  })

  test("reads the row's currency in capitals, or the account's when blank", () => {
    const mapping: Mapping = { ...OUT, currency: 'Currency' }
    const rows = rowsOf(
      ['Date,Amount,Description,Currency', '2026-07-14,-1,a,eur', '2026-07-15,-2,b,'],
      mapping,
      'CZK',
    )
    expect(rows.map((row) => row.currency)).toEqual(['EUR', 'CZK'])
  })

  test("does not refuse another currency's amount and checks fits only for the account's currency", () => {
    const mapping: Mapping = { ...OUT, currency: 'Currency' }
    expect(
      problemsOf(['Date,Amount,Description,Currency', '2026-07-14,12.505,Tea,EUR'], mapping, 'CZK'),
    ).toEqual([{ line: 2, why: 'amount', text: '12.505' }])
    const shown = rowsOf(
      ['Date,Amount,Description,Currency', '2026-07-14,12.50,Tea,EUR'],
      mapping,
      'CZK',
    )
    expect(shown[0]?.currency).toBe('EUR')
    const yen = rowsOf(
      ['Date,Amount,Description,Currency', '2026-07-14,1.50,Tea,EUR'],
      mapping,
      'JPY',
    )
    expect(yen[0]?.amount).toBe('1.50')
  })

  test('reads a liability row with an amount above zero as money out', () => {
    expect(rowsOf(['Date,Amount,Description', '2026-07-14,12.50,Coffee'], OWED)[0]?.amount).toBe(
      '-12.50',
    )
  })

  test('reads a liability row with an amount below zero as money in', () => {
    expect(rowsOf(['Date,Amount,Description', '2026-07-15,-40.00,Payment'], OWED)[0]?.amount).toBe(
      '40.00',
    )
  })

  test('keeps a liability zero row as zero money in', () => {
    expect(rowsOf(['Date,Amount,Description', '2026-07-16,0.00,Card check'], OWED)[0]?.amount).toBe(
      '0.00',
    )
  })

  test('reads a signed row as it is written', () => {
    expect(rowsOf(['Date,Amount,Description', '2026-07-14,12.50,Coffee'], OUT)[0]?.amount).toBe(
      '12.50',
    )
  })

  test("checks fits on a liability row's cell as written", () => {
    expect(
      problemsOf(['Date,Amount,Description', '2026-07-14,1500.50,Ramen'], OWED, 'JPY'),
    ).toEqual([{ line: 2, why: 'fits', text: '1500.50' }])
  })

  test('reads a named-month date', () => {
    expect(rowsOf(['Date,Amount,Description', '28 Nov 2024,-6.35,Coffee'])[0]?.date).toBe(
      '2024-11-28',
    )
  })

  test('reads a one- or two-digit day before an English month', () => {
    for (const date of ['8 Nov 2026', '08 Nov 2026']) {
      expect(rowsOf(['Date,Amount,Description', `${date},-1.00,Coffee`])[0]?.date).toBe(
        '2026-11-08',
      )
    }
  })

  const THREE_LETTER_MONTHS = [
    ['Jan', '01'],
    ['Feb', '02'],
    ['Mar', '03'],
    ['Apr', '04'],
    ['May', '05'],
    ['Jun', '06'],
    ['Jul', '07'],
    ['Aug', '08'],
    ['Sep', '09'],
    ['Oct', '10'],
    ['Nov', '11'],
    ['Dec', '12'],
  ] as const

  test.each(THREE_LETTER_MONTHS)('reads each three-letter month name', (month, number) => {
    const date = `15 ${month} 2026`
    expect(rowsOf(['Date,Amount,Description', `${date},-1.00,Coffee`])[0]?.date).toBe(
      `2026-${number}-15`,
    )
  })

  test('reads each whole month name in any case', () => {
    for (const date of ['1 january 2026', '1 JAN 2026', '1 January 2026']) {
      expect(rowsOf(['Date,Amount,Description', `${date},-1.00,Coffee`])[0]?.date).toBe(
        '2026-01-01',
      )
    }
  })

  test('refuses a named date that is not on the calendar', () => {
    expect(problemsOf(['Date,Amount,Description', '30 Feb 2026,-1.00,Coffee'])).toEqual([
      { line: 2, why: 'date', text: '30 Feb 2026' },
    ])
  })

  test('refuses named dates that are not the day, month and year by pattern', () => {
    for (const date of [
      'Nov 28 2024',
      '28 Nov 24',
      '28-Nov-2024',
      '28 Nev 2024',
      '28 Sept 2024',
      '28  Nov 2024',
      '28 Nov 2024 09:30',
    ]) {
      expect(problemsOf(['Date,Amount,Description', `${date},-1.00,Coffee`])).toEqual([
        { line: 2, why: 'date', text: date },
      ])
    }
  })

  test('reads a header and 3,000 rows with the last at line 3,001', () => {
    const lines = ['Date,Amount,Description']
    for (let i = 1; i <= 3000; i++) lines.push(`2026-07-14,-${i}.00,Row ${i}`)
    const rows = rowsOf(lines)
    expect(rows).toHaveLength(3000)
    expect(rows.at(-1)?.line).toBe(3001)
  })
})

describe('readStatement with an in or out column', () => {
  test('reads an OUT row as money out', () => {
    expect(rowsOf(TYPED, BY_WORD).find((row) => row.description === 'Coffee')?.amount).toBe(
      '-12.50',
    )
  })

  test('reads an IN row as money in', () => {
    expect(rowsOf(TYPED, BY_WORD).find((row) => row.description === 'Gift')?.amount).toBe('40.00')
  })

  test('matches a word trimmed and in any case', () => {
    expect(rowsOf([TYPED[0] ?? '', '2026-07-14,12.50,Coffee, out '], BY_WORD)[0]?.amount).toBe(
      '-12.50',
    )
  })

  test('reads a -12.50 row with OUT as -12.50, not flipped twice', () => {
    expect(rowsOf([TYPED[0] ?? '', '2026-07-14,-12.50,Coffee,OUT'], BY_WORD)[0]?.amount).toBe(
      '-12.50',
    )
  })

  test('reads a -12.50 row with IN as money in, the word deciding', () => {
    expect(rowsOf([TYPED[0] ?? '', '2026-07-14,-12.50,Coffee,IN'], BY_WORD)[0]?.amount).toBe(
      '12.50',
    )
  })

  test('keeps a zero row with OUT as zero', () => {
    expect(rowsOf([TYPED[0] ?? '', '2026-07-16,0.00,Card check,OUT'], BY_WORD)[0]?.amount).toBe(
      '0.00',
    )
  })

  test('answers a third word as neither, with no amount', () => {
    const read = readOf([...TYPED, NEUTRAL], BY_WORD)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(read.neither).toEqual([
      { line: 4, date: '2026-07-16', description: 'Swap', word: 'NEUTRAL', why: 'direction' },
    ])
  })

  test('answers a blank word as neither with an empty word', () => {
    const read = readOf([...TYPED, '2026-07-16,5.00,Swap,'], BY_WORD)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(read.neither).toEqual([
      { line: 4, date: '2026-07-16', description: 'Swap', word: '', why: 'direction' },
    ])
  })

  test('answers a word other than the single out word as neither', () => {
    const oneWord: Mapping = {
      ...BY_WORD,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'OUT',
        inWord: null,
      },
    }
    const read = readOf(TYPED, oneWord)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee'])
    expect(read.neither).toEqual([
      { line: 3, date: '2026-07-15', description: 'Gift', word: 'IN', why: 'direction' },
    ])
  })

  test('leaves a neither row out before checking fits', () => {
    const read = readOf([TYPED[0] ?? '', '2026-07-16,5.50,Swap,NEUTRAL'], BY_WORD, 'JPY')
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows).toEqual([])
    expect(read.neither).toEqual([
      { line: 2, date: '2026-07-16', description: 'Swap', word: 'NEUTRAL', why: 'direction' },
    ])
  })

  test('leaves out a neither row with a bad date, with a blank day', () => {
    const read = readOf([...TYPED, '14/07/2026,5.00,Swap,NEUTRAL'], BY_WORD)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(read.neither).toEqual([
      { line: 4, date: '', description: 'Swap', word: 'NEUTRAL', why: 'direction' },
    ])
  })

  test('leaves out a neither row with a bad amount, with its day', () => {
    const read = readOf([...TYPED, '2026-07-16,abc,Swap,NEUTRAL'], BY_WORD)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Gift'])
    expect(read.neither).toEqual([
      { line: 4, date: '2026-07-16', description: 'Swap', word: 'NEUTRAL', why: 'direction' },
    ])
  })

  test('still refuses a bad date on a row its word would write out', () => {
    expect(problemsOf([...TYPED, '14/07/2026,12.50,Mug,OUT'], BY_WORD)).toEqual([
      { line: 4, why: 'date', text: '14/07/2026' },
    ])
  })

  test('still refuses a bad amount on a row its word would write in', () => {
    expect(problemsOf([...TYPED, '2026-07-16,abc,Mug,IN'], BY_WORD)).toEqual([
      { line: 4, why: 'amount', text: 'abc' },
    ])
  })

  test('answers no neither rows for the signed layout', () => {
    const read = readOf(COMMA, OUT)
    if (!read.ok) throw new Error('expected rows')
    expect(read.neither).toEqual([])
  })

  test('throws when the in or out column is missing from the header', () => {
    const missing: Mapping = {
      ...BY_WORD,
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Kind',
        outWord: 'OUT',
        inWord: 'IN',
      },
    }
    expect(() => readStatement(tableOf(TYPED.join('\n')), missing, 'CZK')).toThrow(
      new RangeError('a mapped column is not in the header'),
    )
  })
})

describe('readStatement with a status column', () => {
  test('leaves out a row whose status didn’t go through, with why status', () => {
    const read = readOf(STATUS, BY_STATUS)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee'])
    expect(read.rows[0]?.amount).toBe('-12.50')
    expect(read.neither).toEqual([
      { line: 3, date: '2026-07-15', description: 'Lamp', word: 'HELD', why: 'status' },
    ])
  })

  test('reads a row for each of several words that went through', () => {
    const mapping: Mapping = {
      ...BY_STATUS,
      status: { column: 'Status', through: ['DONE', 'HELD'] },
    }
    const read = readOf(STATUS, mapping)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Lamp'])
    expect(read.neither).toEqual([])
  })

  test('matches a status word trimmed and in any case', () => {
    const mapping: Mapping = { ...BY_STATUS, status: { column: 'Status', through: ['Done'] } }
    const read = readOf([STATUS[0] ?? '', '2026-07-14,-12.50,Coffee, done '], mapping)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee'])
  })

  test('answers a blank status as left out with an empty word', () => {
    const read = readOf([STATUS[0] ?? '', '2026-07-15,-40.00,Lamp,'], BY_STATUS)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows).toEqual([])
    expect(read.neither).toEqual([
      { line: 2, date: '2026-07-15', description: 'Lamp', word: '', why: 'status' },
    ])
  })

  test('reads every row when no status column is mapped', () => {
    const read = readOf(STATUS, OUT)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Lamp'])
    expect(read.neither).toEqual([])
  })

  test('reads a blank status while no status column is mapped', () => {
    const read = readOf([STATUS[0] ?? '', STATUS[1] ?? '', '2026-07-15,-40.00,Lamp,'], OUT)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee', 'Lamp'])
    expect(read.neither).toEqual([])
  })

  test('leaves every row out when through is empty', () => {
    const mapping: Mapping = { ...BY_STATUS, status: { column: 'Status', through: [] } }
    const read = readOf(STATUS, mapping)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows).toEqual([])
    expect(read.neither.map((row) => row.description)).toEqual(['Coffee', 'Lamp'])
  })

  test('leaves a row out by its status before its in or out word', () => {
    const mapping: Mapping = {
      ...BY_WORD,
      status: { column: 'Status', through: ['DONE'] },
    }
    const read = readOf(
      ['Date,Amount,Description,Type,Status', '2026-07-16,5.00,Swap,NEUTRAL,HELD'],
      mapping,
    )
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows).toEqual([])
    expect(read.neither).toEqual([
      { line: 2, date: '2026-07-16', description: 'Swap', word: 'HELD', why: 'status' },
    ])
  })

  test('leaves a row out by its in or out word when its status went through', () => {
    const mapping: Mapping = {
      ...BY_WORD,
      status: { column: 'Status', through: ['DONE'] },
    }
    const read = readOf(
      ['Date,Amount,Description,Type,Status', '2026-07-16,5.00,Swap,NEUTRAL,DONE'],
      mapping,
    )
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows).toEqual([])
    expect(read.neither).toEqual([
      { line: 2, date: '2026-07-16', description: 'Swap', word: 'NEUTRAL', why: 'direction' },
    ])
  })

  test('leaves a row out by its status before checking fits', () => {
    const read = readOf([STATUS[0] ?? '', '2026-07-16,5.50,Lamp,HELD'], BY_STATUS, 'JPY')
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows).toEqual([])
    expect(read.neither.map((row) => row.description)).toEqual(['Lamp'])
  })

  test('throws when the status column is missing from the header', () => {
    const mapping: Mapping = {
      ...OUT,
      status: { column: 'State', through: ['DONE'] },
    }
    expect(() => readStatement(tableOf(STATUS.join('\n')), mapping, 'CZK')).toThrow(
      new RangeError('a mapped column is not in the header'),
    )
  })

  test('leaves out a status row with a bad date, with a blank day', () => {
    const read = readOf([...STATUS, '14/07/2026,-3.00,Mug,HELD'], BY_STATUS)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee'])
    expect(read.neither.at(-1)).toEqual({
      line: 4,
      date: '',
      description: 'Mug',
      word: 'HELD',
      why: 'status',
    })
  })

  test('leaves out a status row with a bad amount, with its day', () => {
    const read = readOf([...STATUS, '2026-07-16,,Mug,HELD'], BY_STATUS)
    if (!read.ok) throw new Error('expected rows')
    expect(read.rows.map((row) => row.description)).toEqual(['Coffee'])
    expect(read.neither.at(-1)).toEqual({
      line: 4,
      date: '2026-07-16',
      description: 'Mug',
      word: 'HELD',
      why: 'status',
    })
  })

  test('still refuses a bad date on a row that would be written', () => {
    expect(problemsOf([...STATUS, '14/07/2026,-3.00,Mug,DONE'], BY_STATUS)).toEqual([
      { line: 4, why: 'date', text: '14/07/2026' },
    ])
  })

  test('still refuses a bad amount on a row that would be written', () => {
    expect(problemsOf([...STATUS, '2026-07-16,,Mug,DONE'], BY_STATUS)).toEqual([
      { line: 4, why: 'amount', text: '' },
    ])
  })
})

describe('readStatement with what a row paid in another currency', () => {
  const PAID = ['Date,Amount,Description,Spent,Spent in', '2026-07-14,-250.00,Bakery,10.00,EUR']
  const BY_PAID: Mapping = { ...OUT, paid: { amount: 'Spent', currency: 'Spent in' } }
  const bakery = (spent: string, code: string): string[] => [
    PAID[0] ?? '',
    `2026-07-14,-250.00,Bakery,${spent},${code}`,
  ]

  test('reads what a row paid in another currency beside its cost', () => {
    expect(rowsOf(PAID, BY_PAID)).toEqual([
      {
        line: 2,
        date: '2026-07-14',
        amount: '-250.00',
        description: 'Bakery',
        currency: 'CZK',
        paid: { amount: '10.00', currency: 'EUR' },
      },
    ])
  })

  test('reads no paid amount when paid columns are unmapped', () => {
    const row = rowsOf(PAID, OUT)[0]
    expect(row).toBeDefined()
    expect('paid' in (row ?? {})).toBe(false)
  })

  test('trims and upper-cases the paid currency code', () => {
    expect(rowsOf(bakery('10.00', ' eur '), BY_PAID)[0]?.paid).toEqual({
      amount: '10.00',
      currency: 'EUR',
    })
  })

  test('drops the sign from what a row paid', () => {
    expect(rowsOf(bakery('-10.00', 'EUR'), BY_PAID)[0]?.paid).toEqual({
      amount: '10.00',
      currency: 'EUR',
    })
  })

  test('reads no paid amount when the row paid in the account’s own currency', () => {
    const row = rowsOf(bakery('10.00', 'CZK'), BY_PAID)[0]
    expect(row).toBeDefined()
    expect('paid' in (row ?? {})).toBe(false)
  })

  test('treats a blank paid code as the account’s currency, with no problem', () => {
    const rows = rowsOf(bakery('', ''), BY_PAID)
    expect(rows).toHaveLength(1)
    expect('paid' in (rows[0] ?? {})).toBe(false)
  })

  test('leaves money in that arrived in another currency out, stopping the import', () => {
    expect(readOf([PAID[0] ?? '', '2026-07-15,250.00,Refund,10.00,EUR'], BY_PAID)).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-15', description: 'Refund', word: 'EUR', why: 'arrived' },
      ],
    })
  })

  test('reads money in as on main when its Target currency is its own or blank', () => {
    const row = {
      line: 2,
      date: '2026-07-15',
      amount: '250.00',
      description: 'Refund',
      currency: 'CZK',
    }
    for (const [spent, code] of [
      ['10.00', 'CZK'],
      ['', ''],
    ] as const) {
      expect(readOf([PAID[0] ?? '', `2026-07-15,250.00,Refund,${spent},${code}`], BY_PAID)).toEqual(
        { ok: true, rows: [row], neither: [] },
      )
    }
  })

  test('leaves money in out whatever its own currency and asks no account for it', () => {
    const mapping: Mapping = { ...BY_PAID, currency: 'Currency' }
    const header = 'Date,Amount,Description,Spent,Spent in,Currency'
    expect(readOf([header, '2026-07-20,10.00,From a friend,250.00,CZK,EUR'], mapping)).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-20', description: 'From a friend', word: 'CZK', why: 'arrived' },
      ],
    })
    expect(readOf([header, '2026-07-20,10.00,From a friend,250.00,EUR,EUR'], mapping)).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-20',
          amount: '10.00',
          description: 'From a friend',
          currency: 'EUR',
        },
      ],
      neither: [],
    })
  })

  test('leaves money in out for an unreadable Target currency, with no line problem', () => {
    expect(readOf([PAID[0] ?? '', '2026-07-15,250.00,Refund,,xyz'], BY_PAID)).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-15', description: 'Refund', word: 'XYZ', why: 'arrived' },
      ],
    })
  })

  test('reads money in as on main when its Target currency holds only dashes', () => {
    const row = {
      line: 2,
      date: '2026-07-15',
      amount: '250.00',
      description: 'Refund',
      currency: 'CZK',
    }
    for (const [spent, code] of [
      ['', '-'],
      ['', '–'],
      ['', '—'],
      ['', '---'],
      ['', ' - '],
      ['', '- -'],
      ['10.00', '-'],
    ] as const) {
      expect(readOf([PAID[0] ?? '', `2026-07-15,250.00,Refund,${spent},${code}`], BY_PAID)).toEqual(
        { ok: true, rows: [row], neither: [] },
      )
    }
  })

  test('leaves money in out for N/A, or a dash beside a word, in its Target currency', () => {
    for (const code of ['N/A', '-EUR', 'N/A -'] as const) {
      expect(readOf([PAID[0] ?? '', `2026-07-15,250.00,Refund,,${code}`], BY_PAID)).toEqual({
        ok: true,
        rows: [],
        neither: [
          {
            line: 2,
            date: '2026-07-15',
            description: 'Refund',
            word: code,
            why: 'arrived',
          },
        ],
      })
    }
  })

  test('reads a dash in what money out paid as a currency it can’t read, as on main', () => {
    expect(readOf([PAID[0] ?? '', '2026-07-14,-250.00,Bakery,10.00,-'], BY_PAID)).toEqual({
      ok: false,
      lines: [{ line: 2, why: 'currency', text: '-' }],
    })
  })

  test('leaves a card’s money in out when it arrived in another currency', () => {
    expect(
      readOf([PAID[0] ?? '', '2026-07-15,-250.00,Refund,10.00,EUR'], {
        ...BY_PAID,
        amount: { kind: 'liability', column: 'Amount' },
      }),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-15', description: 'Refund', word: 'EUR', why: 'arrived' },
      ],
    })
  })

  test('decides a card row’s side before reading what it paid', () => {
    const row = rowsOf([PAID[0] ?? '', '2026-07-14,250.00,Bakery,10.00,EUR'], {
      ...BY_PAID,
      amount: { kind: 'liability', column: 'Amount' },
    })[0]
    expect(row?.amount).toBe('-250.00')
    expect(row?.paid).toEqual({ amount: '10.00', currency: 'EUR' })
  })

  test('reads what an in or out row paid once its word decides the side', () => {
    const row = rowsOf(
      ['Date,Amount,Description,Spent,Spent in,Type', '2026-07-14,250.00,Bakery,10.00,EUR,OUT'],
      { ...BY_PAID, amount: BY_WORD.amount },
    )[0]
    expect(row?.amount).toBe('-250.00')
    expect(row?.paid).toEqual({ amount: '10.00', currency: 'EUR' })
  })

  test('never reads what a row in another currency paid', () => {
    const mapping: Mapping = { ...BY_PAID, currency: 'Currency' }
    const read = readOf(
      ['Date,Amount,Description,Spent,Spent in,Currency', '2026-07-14,-12.00,Tea,abc,XYZ,EUR'],
      mapping,
    )
    expect(read).toMatchObject({
      ok: true,
      rows: [{ description: 'Tea', currency: 'EUR' }],
    })
    if (!read.ok) throw new Error('expected rows')
    expect('paid' in (read.rows[0] ?? {})).toBe(false)
  })

  test('never reads what a row left out by its status or its word paid', () => {
    const mapping: Mapping = {
      ...BY_PAID,
      amount: BY_WORD.amount,
      status: { column: 'Status', through: ['DONE'] },
    }
    expect(
      readOf(
        [
          'Date,Amount,Description,Spent,Spent in,Status,Type',
          '2026-07-14,-250.00,Bakery,abc,XYZ,HELD,OUT',
          '2026-07-15,250.00,Ramen,abc,XYZ,DONE,NEUTRAL',
        ],
        mapping,
      ),
    ).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, date: '2026-07-14', description: 'Bakery', word: 'HELD', why: 'status' },
        { line: 3, date: '2026-07-15', description: 'Ramen', word: 'NEUTRAL', why: 'direction' },
      ],
    })
  })

  test('refuses a paid code it doesn’t know, naming the line', () => {
    expect(problemsOf(bakery('10.00', 'XYZ'), BY_PAID)).toEqual([
      { line: 2, why: 'currency', text: 'XYZ' },
    ])
  })

  test('refuses a paid amount it can’t read', () => {
    expect(problemsOf(bakery('abc', 'EUR'), BY_PAID)).toEqual([
      { line: 2, why: 'amount', text: 'abc' },
    ])
  })

  test('refuses an empty paid amount', () => {
    expect(problemsOf(bakery('', 'EUR'), BY_PAID)).toEqual([{ line: 2, why: 'amount', text: '' }])
  })

  test('refuses a paid amount of zero', () => {
    expect(problemsOf(bakery('0.00', 'EUR'), BY_PAID)).toEqual([
      { line: 2, why: 'amount', text: '0.00' },
    ])
  })

  test('refuses paid cents a whole currency doesn’t have, naming its code', () => {
    expect(problemsOf(bakery('1500.50', 'JPY'), BY_PAID)).toEqual([
      { line: 2, why: 'fits', text: '1500.50', currency: 'JPY' },
    ])
  })

  test('formats a whole-currency paid amount with its cents', () => {
    expect(rowsOf(bakery('1500', 'JPY'), BY_PAID)[0]?.paid).toEqual({
      amount: '1500.00',
      currency: 'JPY',
    })
  })

  test('throws when a paid column is missing from the header', () => {
    const mapping: Mapping = {
      ...BY_PAID,
      paid: { amount: 'Spent', currency: 'Code' },
    }
    expect(() => readOf(PAID, mapping)).toThrow(
      new RangeError('a mapped column is not in the header'),
    )
  })
})

describe('stopsImport', () => {
  test('stops only for a fee or money in in another currency, or a move of no money with a fee', () => {
    for (const why of ['fee', 'arrived', 'zeroFee'] as const) {
      expect(stopsImport({ why })).toBe(true)
    }
    for (const why of ['direction', 'status', 'move', 'zero'] as const) {
      expect(stopsImport({ why })).toBe(false)
    }
  })

  test('lists each row that stops the import as its lines, all highest first', () => {
    const rows: NeitherRow[] = [
      { line: 3, date: '2026-07-14', description: 'A', word: 'EUR', why: 'fee' },
      { line: 4, last: 5, date: '2026-07-14', description: 'B', word: 'EUR', why: 'arrived' },
      { line: 6, date: '2026-07-14', description: 'C', word: 'NEUTRAL', why: 'zeroFee' },
      { line: 8, date: '2026-07-14', description: 'D', word: 'NEUTRAL', why: 'zero' },
      { line: 9, last: 10, date: '2026-07-14', description: 'E', word: 'CAD', why: 'move' },
      { line: 12, last: 14, date: '2026-07-14', description: 'F', word: 'EUR', why: 'fee' },
    ]
    expect(rowsToCut(rows)).toEqual([[14, 13, 12], [6], [5, 4], [3]])
    expect(rowsToCut(rows.toReversed())).toEqual([[14, 13, 12], [6], [5, 4], [3]])
    expect(rowsToCut([])).toEqual([])
  })
})

describe('readStatement on a row that spans lines', () => {
  const SPAN_FEE: Mapping = { ...OUT, fee: { amount: 'Charge', currency: 'Charge in', on: 'top' } }

  test('carries the last line of a left-out row only when it spans lines', () => {
    const read = readOf(
      [
        'Description,Date,Amount,Charge,Charge in',
        '"Museum',
        '",2026-07-04,-15.00,0.40,EUR',
        'Gallery,2026-07-05,-20.00,0.50,EUR',
      ],
      SPAN_FEE,
    )

    expect(read).toEqual({
      ok: true,
      rows: [],
      neither: [
        { line: 2, last: 3, date: '2026-07-04', description: 'Museum', word: 'EUR', why: 'fee' },
        { line: 4, date: '2026-07-05', description: 'Gallery', word: 'EUR', why: 'fee' },
      ],
    })
    if (!read.ok) throw new Error('expected neither rows')
    expect('last' in (read.neither[1] ?? {})).toBe(false)
  })

  test('writes a row that spans lines with no last line in it', () => {
    expect(readOf(['Description,Date,Amount', '"Museum', '",2026-07-04,-15.00'])).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          date: '2026-07-04',
          amount: '-15.00',
          description: 'Museum',
          currency: 'CZK',
        },
      ],
      neither: [],
    })
  })
})
