import type { AddableKind } from '@have-fish/core/account-kind'
import { readCsv } from '@have-fish/core/csv'
import type { Mapping } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import {
  asLiability,
  assign,
  byHand,
  columnsOf,
  complete,
  type Draft,
  importable,
  openFile,
  problemWords,
  refusalWords,
  sides,
  stillOpen,
} from './importing'

const COMMA_TEXT = 'Date,Amount,Description\n2026-07-14,-12.50,Coffee'
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)

const account = (
  id: string,
  currency: string | null,
  kind: AddableKind = 'bank',
): ListedAccount => ({
  id,
  name: id,
  kind,
  currency,
  start: null,
  balance: [],
  awaiting: [],
})

const VISA = account('visa', 'CZK', 'card')
const CZK = account('wise:czk', 'CZK')
const DRAFT: Draft = {
  date: 'Date',
  amount: { kind: 'signed', column: 'Amount' },
  description: 'Description',
}

describe('openFile', () => {
  test('refuses a file whose name is not a CSV, and reads one whose name is, in any case', () => {
    expect(openFile('statement.pdf', bytesOf(COMMA_TEXT))).toEqual({
      file: 'statement.pdf',
      refusal: { why: 'notCsv' },
    })
    const comma = readCsv(COMMA_TEXT)
    if (!comma.ok) throw new Error('expected a table')
    const bytes = bytesOf(COMMA_TEXT)
    const opened = openFile('JULY.CSV', bytes)
    expect(opened).toEqual({
      file: 'JULY.CSV',
      table: comma.table,
      bytes,
    })
    if (!('table' in opened)) throw new Error('expected a table')
    expect(opened.bytes).toBe(bytes)
  })

  test('refuses bytes that are not UTF-8 and reads UTF-8', () => {
    const windows1252 = new Uint8Array([
      ...bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Caf'),
      0xe9,
    ])
    expect(openFile('july.csv', windows1252)).toEqual({
      file: 'july.csv',
      refusal: { why: 'encoding' },
    })
    const utf8 = openFile('july.csv', bytesOf('Date,Amount,Description\n2026-07-14,-12.50,Café'))
    expect(utf8).toMatchObject({ file: 'july.csv' })
    if (!('table' in utf8)) throw new Error('expected a table')
    expect(utf8.table.rows[0]?.cells.at(-1)).toBe('Café')
  })
})

describe('refusalWords', () => {
  test('names each refused file with its copy, and has none for a table', () => {
    const refused = (file: string, bytes: Uint8Array<ArrayBuffer>): string | null =>
      refusalWords(openFile(file, bytes))
    expect(refused('statement.pdf', bytesOf(COMMA_TEXT))).toBe(
      copy.imports.drop.notCsv('statement.pdf'),
    )
    const bad = new Uint8Array([0xe9])
    expect(refused('july.csv', bad)).toBe(copy.imports.drop.encoding('july.csv'))
    expect(refused('empty.csv', bytesOf(''))).toBe(copy.imports.drop.empty('empty.csv'))
    expect(refused('few.csv', bytesOf('Date,Amount\n2026-07-14,1'))).toBe(
      copy.imports.drop.tooFew('few.csv'),
    )
    expect(refused('twice.csv', bytesOf('Date,Amount,Amount\n2026-07-14,1,2'))).toBe(
      copy.imports.drop.repeated('twice.csv', 'Amount'),
    )
    expect(refused('quote.csv', bytesOf('Date,Amount,Description\n2026-07-14,"-12.50,x'))).toBe(
      copy.imports.drop.quote('quote.csv', 2),
    )
    expect(refused('ragged.csv', bytesOf('Date,Amount,Description\n2026-07-14,-1'))).toBe(
      copy.imports.drop.ragged('ragged.csv', 2, 2, 3),
    )
    expect(refused('ok.csv', bytesOf(COMMA_TEXT))).toBeNull()
  })
})

describe('problemWords', () => {
  test('names each line problem with its copy', () => {
    expect(problemWords({ line: 2, why: 'date', text: '14/07/2026' }, 'CZK')).toBe(
      copy.imports.lines.date(2, '14/07/2026'),
    )
    expect(problemWords({ line: 3, why: 'amount', text: '1,234.56' }, 'CZK')).toBe(
      copy.imports.lines.amount(3, '1,234.56'),
    )
    expect(problemWords({ line: 4, why: 'fits', text: '1500.50' }, 'JPY')).toBe(
      copy.imports.lines.fits(4, '1500.50', 'JPY'),
    )
  })
})

describe('importable', () => {
  test('keeps only the accounts that hold one currency, in the order given', () => {
    expect(
      importable([account('wise:czk', 'CZK'), account('wallet', null), account('visa', 'CAD')]).map(
        (a) => a.id,
      ),
    ).toEqual(['wise:czk', 'visa'])
  })
})

describe('assign', () => {
  test('unsets each role that loses its column to another, and sets currency to null', () => {
    expect(
      assign({ date: 'Date', amount: { kind: 'signed', column: 'Amount' } }, 'description', 'Date'),
    ).toEqual({ amount: { kind: 'signed', column: 'Amount' }, description: 'Date' })
    expect(assign({ description: 'Description' }, 'date', 'Description')).toEqual({
      date: 'Description',
    })
    expect(
      assign({ amount: { kind: 'signed', column: 'Amount' } }, 'description', 'Amount'),
    ).toEqual({ description: 'Amount' })
    expect(assign({ currency: 'Currency' }, 'amount', 'Currency')).toEqual({
      amount: { kind: 'signed', column: 'Currency' },
      currency: null,
    })
    expect(assign({ date: 'Date', currency: 'Currency' }, 'currency', null)).toEqual({
      date: 'Date',
      currency: null,
    })
  })
})

describe('stillOpen', () => {
  test('is true only for an opened table with the very bytes', () => {
    const bytes = bytesOf(COMMA_TEXT)
    const opened = openFile('july.csv', bytes)

    expect(stillOpen(opened, bytes)).toBe(true)
    expect(stillOpen(opened, new Uint8Array(bytes))).toBe(false)
    expect(stillOpen(null, bytes)).toBe(false)
    expect(stillOpen(openFile('statement.pdf', bytes), bytes)).toBe(false)
  })
})

describe('complete', () => {
  test('is null until date, amount and description are set, and defaults currency to null', () => {
    expect(
      complete({ date: 'Date', amount: { kind: 'signed', column: 'Amount' } }, false),
    ).toBeNull()
    expect(
      complete(
        {
          date: 'Date',
          amount: { kind: 'signed', column: 'Amount' },
          description: 'Description',
        },
        false,
      ),
    ).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    } satisfies Mapping)
  })

  test('copies the amount layout so the mapping holds no state proxy', () => {
    const amount = { kind: 'signed' as const, column: 'Amount' }
    const m = { date: 'Date', amount, description: 'Description' }
    const done = complete(m, false)

    expect(done).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(done?.amount).not.toBe(amount)
  })

  test('builds the mapping amount from the switch without the hand field', () => {
    expect(complete(DRAFT, true)).toEqual({
      date: 'Date',
      amount: { kind: 'liability', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(complete(DRAFT, false)).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
  })
})

describe('asLiability', () => {
  test('follows the account, a card or a loan on and a bank or none off', () => {
    expect(asLiability({}, VISA)).toBe(true)
    expect(asLiability({}, account('loan', 'CZK', 'loan'))).toBe(true)
    expect(asLiability({}, CZK)).toBe(false)
    expect(asLiability({}, null)).toBe(false)
  })

  test('lets a hand choice win over the account', () => {
    expect(asLiability({ liability: false }, VISA)).toBe(false)
    expect(asLiability({ liability: true }, CZK)).toBe(true)
  })
})

describe('byHand', () => {
  test('sets the hand choice from a flip', () => {
    expect(byHand({}, false, VISA)).toEqual({ liability: false })
    expect(byHand({}, true, CZK)).toEqual({ liability: true })
  })

  test('follows the account again when flipped back', () => {
    expect(byHand({ liability: false }, true, VISA)).toEqual({})
  })

  test('keeps the hand choice when a column changes', () => {
    expect(assign({ ...DRAFT, liability: false }, 'description', 'Date')).toEqual({
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Date',
      liability: false,
    })
    expect(assign({ ...DRAFT, liability: false }, 'currency', null)).toEqual({
      ...DRAFT,
      currency: null,
      liability: false,
    })
  })
})

describe('columnsOf', () => {
  test('lists the named columns in the header order', () => {
    expect(columnsOf(['Date', '', 'Amount'])).toEqual(['Date', 'Amount'])
  })
})

describe('sides', () => {
  test('puts a negative amount under out without its minus, anything else under in, and zero under in', () => {
    expect(sides('-12.50')).toEqual({ out: '12.50', in: null })
    expect(sides('1500.00')).toEqual({ out: null, in: '1500.00' })
    expect(sides('0.00')).toEqual({ out: null, in: '0.00' })
  })
})
