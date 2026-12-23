import type { AddableKind } from '@have-fish/core/account-kind'
import { type CsvTable, readCsv } from '@have-fish/core/csv'
import type { Mapping, NeitherRow, StatementRow } from '@have-fish/core/statement'
import { describe, expect, test } from 'vitest'
import { copy } from '../../../copy'
import type { ListedAccount, WireFailure } from '../../../shared/commands'
import { wordsFor } from '../../ledger/refusals'
import {
  asLiability,
  assign,
  byHand,
  chooseWord,
  columnsOf,
  complete,
  type Draft,
  importable,
  inLineOrder,
  loadWords,
  openedLine,
  openFile,
  pickStatus,
  problemWords,
  refusalWords,
  sides,
  sortStatus,
  stillOpen,
  wordsOf,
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
  amount: 'Amount',
  description: 'Description',
}

const tableOf = (words: string[], column: string): CsvTable => ({
  header: [column],
  rows: words.map((word, i) => ({ line: i + 2, cells: [word] })),
})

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
    expect(assign({ date: 'Date', amount: 'Amount' }, 'description', 'Date')).toEqual({
      amount: 'Amount',
      description: 'Date',
    })
    expect(assign({ description: 'Description' }, 'date', 'Description')).toEqual({
      date: 'Description',
    })
    expect(assign({ amount: 'Amount' }, 'description', 'Amount')).toEqual({
      description: 'Amount',
    })
    expect(assign({ currency: 'Currency' }, 'amount', 'Currency')).toEqual({
      amount: 'Currency',
      currency: null,
    })
    expect(assign({ date: 'Date', currency: 'Currency' }, 'currency', null)).toEqual({
      date: 'Date',
      currency: null,
    })
  })

  test('sets a direction column beside the other roles', () => {
    expect(assign(DRAFT, 'direction', 'Type')).toEqual({ ...DRAFT, direction: 'Type' })
  })

  test('clears the direction and both words when another role takes its column', () => {
    expect(
      assign({ ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }, 'description', 'Type'),
    ).toEqual({ date: 'Date', amount: 'Amount', description: 'Type' })
  })

  test('clears both words when the direction moves to another column', () => {
    expect(
      assign({ direction: 'Type', outWord: 'OUT', inWord: 'IN' }, 'direction', 'Kind'),
    ).toEqual({ direction: 'Kind' })
  })

  test('clears the direction and both words when direction is set to None', () => {
    expect(
      assign({ ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }, 'direction', null),
    ).toEqual(DRAFT)
  })

  test('keeps a hand choice on the switch when direction is set to None', () => {
    expect(
      assign(
        { ...DRAFT, liability: false, direction: 'Type', outWord: 'OUT', inWord: 'IN' },
        'direction',
        null,
      ),
    ).toEqual({ ...DRAFT, liability: false })
  })

  test('sets a status column beside the other roles', () => {
    expect(assign(DRAFT, 'status', 'Status')).toEqual({ ...DRAFT, status: 'Status' })
  })

  test('clears the status and its sorts when status is set to None', () => {
    expect(
      assign({ ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] }, 'status', null),
    ).toEqual(DRAFT)
  })

  test('clears the status and its sorts when another role takes its column', () => {
    expect(
      assign(
        { ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] },
        'description',
        'Status',
      ),
    ).toEqual({ date: 'Date', amount: 'Amount', description: 'Status' })
  })

  test('clears the old column’s sorts when status moves', () => {
    const moved = assign(
      { ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] },
      'status',
      'Note',
    )
    expect(moved).toEqual({ ...DRAFT, status: 'Note' })
    expect(moved).not.toHaveProperty('sorts')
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
    expect(complete({ date: 'Date', amount: 'Amount' }, false)).toBeNull()
    expect(
      complete(
        {
          date: 'Date',
          amount: 'Amount',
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

  test('builds the mapping amount from the switch without the hand field', () => {
    const liability = complete({ ...DRAFT, liability: false }, true)
    expect(liability).toEqual({
      date: 'Date',
      amount: { kind: 'liability', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(liability).not.toHaveProperty('liability')
    const signed = complete({ ...DRAFT, liability: true }, false)
    expect(signed).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(signed).not.toHaveProperty('liability')
  })

  test('builds a direction amount from the column and both words', () => {
    const mapping = complete({ ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }, false)
    expect(mapping).toEqual({
      date: 'Date',
      amount: {
        kind: 'direction',
        column: 'Amount',
        direction: 'Type',
        outWord: 'OUT',
        inWord: 'IN',
      },
      description: 'Description',
      currency: null,
    })
    expect(mapping).not.toHaveProperty('direction')
    expect(mapping).not.toHaveProperty('outWord')
    expect(mapping).not.toHaveProperty('inWord')
  })

  test('builds the same direction amount whatever the switch says', () => {
    const mapping = complete({ ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: 'IN' }, true)
    expect(mapping?.amount).toEqual({
      kind: 'direction',
      column: 'Amount',
      direction: 'Type',
      outWord: 'OUT',
      inWord: 'IN',
    })
  })

  test('is null while a direction column has no out word', () => {
    expect(complete({ ...DRAFT, direction: 'Type' }, false)).toBeNull()
  })

  test('is null until both words are picked', () => {
    expect(complete({ ...DRAFT, direction: 'Type', outWord: 'OUT' }, false)).toBeNull()
  })

  test('builds a one-word direction amount with a null in word', () => {
    const mapping = complete({ ...DRAFT, direction: 'Type', outWord: 'OUT', inWord: null }, false)
    expect(mapping?.amount).toEqual({
      kind: 'direction',
      column: 'Amount',
      direction: 'Type',
      outWord: 'OUT',
      inWord: null,
    })
  })

  test('leaves Keep None out of the mapping', () => {
    const mapping = complete({ ...DRAFT, keepNone: true }, false)
    expect(mapping).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(mapping).not.toHaveProperty('keepNone')
  })

  test('is null while a status word is unsorted', () => {
    expect(
      complete(
        {
          ...DRAFT,
          status: 'Status',
          sorts: [
            { word: 'DONE', went: true },
            { word: 'HELD', went: null },
          ],
        },
        false,
      ),
    ).toBeNull()
  })

  test('builds the status words that went through into the mapping', () => {
    expect(
      complete(
        {
          ...DRAFT,
          status: 'Status',
          sorts: [
            { word: 'DONE', went: true },
            { word: 'HELD', went: false },
          ],
        },
        false,
      ),
    ).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
      status: { column: 'Status', through: ['DONE'] },
    })
  })

  test('leaves status out of the mapping when no status column is picked', () => {
    const mapping = complete(DRAFT, false)
    expect(mapping).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(mapping).not.toBeNull()
    if (mapping !== null) expect('status' in mapping).toBe(false)
  })

  test('is null when a status column was picked with no word to sort', () => {
    expect(complete({ ...DRAFT, status: 'Status' }, false)).toBeNull()
  })

  test('builds an empty through list when every status word is out', () => {
    expect(
      complete(
        {
          ...DRAFT,
          status: 'Status',
          sorts: [
            { word: 'DONE', went: false },
            { word: 'HELD', went: false },
          ],
        },
        false,
      ),
    ).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
      status: { column: 'Status', through: [] },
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
      amount: 'Amount',
      description: 'Date',
      liability: false,
    })
    expect(assign({ ...DRAFT, liability: false }, 'currency', null)).toEqual({
      ...DRAFT,
      currency: null,
      liability: false,
    })
  })

  test('keeps Keep None through a switch flip', () => {
    expect(byHand({ ...DRAFT, keepNone: true }, true, CZK)).toEqual({
      ...DRAFT,
      keepNone: true,
      liability: true,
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

describe('wordsOf', () => {
  test('lists each word once as first written in order met, blanks skipped', () => {
    expect(wordsOf(tableOf(['OUT', 'IN', 'out', '', 'IN'], 'Type'), 'Type')).toEqual(['OUT', 'IN'])
  })

  test('offers at most the first twelve different words', () => {
    const words = Array.from({ length: 15 }, (_, i) => `W${i + 1}`)
    expect(wordsOf(tableOf(words, 'Type'), 'Type')).toEqual(words.slice(0, 12))
  })

  test('takes a limit for the words it offers', () => {
    const words = Array.from({ length: 15 }, (_, i) => `W${i + 1}`)
    expect(wordsOf(tableOf(words, 'Type'), 'Type', 13)).toEqual(words.slice(0, 13))
  })
})

describe('pickStatus and sortStatus', () => {
  test('sets status with each word as first written, at null', () => {
    expect(pickStatus(DRAFT, tableOf(['DONE', 'HELD', 'done', ''], 'Status'), 'Status')).toEqual({
      ...DRAFT,
      status: 'Status',
      sorts: [
        { word: 'DONE', went: null },
        { word: 'HELD', went: null },
      ],
    })
  })

  test('sorts exactly twelve status words, the last that fits', () => {
    const words = Array.from({ length: 12 }, (_, i) => `W${i + 1}`)
    expect(pickStatus(DRAFT, tableOf(words, 'Status'), 'Status')).toEqual({
      ...DRAFT,
      status: 'Status',
      sorts: words.map((word) => ({ word, went: null })),
    })
  })

  test('sets status with no sorts key when the column holds more than twelve words', () => {
    const words = Array.from({ length: 13 }, (_, i) => `W${i + 1}`)
    const picked = pickStatus(DRAFT, tableOf(words, 'Status'), 'Status')
    expect(picked).toEqual({ ...DRAFT, status: 'Status' })
    expect(picked).not.toHaveProperty('sorts')
  })

  test('starts the new column’s words at null when status moves', () => {
    const moved = pickStatus(
      { ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] },
      tableOf(['A', 'B'], 'Note'),
      'Note',
    )
    expect(moved).toEqual({
      ...DRAFT,
      status: 'Note',
      sorts: [
        { word: 'A', went: null },
        { word: 'B', went: null },
      ],
    })
  })

  test('leaves no old sorts when status moves to a column of too many words', () => {
    const words = Array.from({ length: 13 }, (_, i) => `N${i + 1}`)
    const moved = pickStatus(
      { ...DRAFT, status: 'Status', sorts: [{ word: 'DONE', went: true }] },
      tableOf(words, 'Note'),
      'Note',
    )
    expect(moved).toEqual({ ...DRAFT, status: 'Note' })
    expect(moved).not.toHaveProperty('sorts')
  })

  test('sorts one word and leaves the rest as they were', () => {
    const draft: Draft = {
      ...DRAFT,
      status: 'Status',
      sorts: [
        { word: 'DONE', went: null },
        { word: 'HELD', went: null },
      ],
    }
    expect(sortStatus(draft, 'HELD', false)).toEqual({
      ...draft,
      sorts: [
        { word: 'DONE', went: null },
        { word: 'HELD', went: false },
      ],
    })
  })
})

describe('chooseWord', () => {
  test('sets the out word and a null in word for a one-word column', () => {
    expect(chooseWord({ direction: 'Type' }, 'out', 'OUT', ['OUT'])).toEqual({
      direction: 'Type',
      outWord: 'OUT',
      inWord: null,
    })
  })

  test('leaves the out word unset when the only word is picked for money in', () => {
    const next = chooseWord({ direction: 'Type' }, 'in', 'OUT', ['OUT'])
    expect(next).toEqual({ direction: 'Type', inWord: 'OUT' })
    expect(next).not.toHaveProperty('outWord')
  })

  test('makes the other word money in when there are two', () => {
    expect(chooseWord({ direction: 'Type' }, 'out', 'OUT', ['OUT', 'IN'])).toEqual({
      direction: 'Type',
      outWord: 'OUT',
      inWord: 'IN',
    })
  })

  test('makes the other word money out when money in is picked first', () => {
    expect(chooseWord({ direction: 'Type' }, 'in', 'OUT', ['OUT', 'IN'])).toEqual({
      direction: 'Type',
      outWord: 'IN',
      inWord: 'OUT',
    })
  })

  test('leaves the other side unset when there are more than two words', () => {
    const next = chooseWord({ direction: 'Type' }, 'out', 'OUT', ['OUT', 'IN', 'NEUTRAL'])
    expect(next).toEqual({ direction: 'Type', outWord: 'OUT' })
    expect(next).not.toHaveProperty('inWord')
  })

  test('clears the other side when it held the word picked here', () => {
    const next = chooseWord({ direction: 'Type', outWord: 'OUT', inWord: 'IN' }, 'in', 'OUT', [
      'OUT',
      'IN',
      'NEUTRAL',
    ])
    expect(next).toEqual({ direction: 'Type', inWord: 'OUT' })
    expect(next).not.toHaveProperty('outWord')
  })

  test('keeps Keep None when a direction word is picked', () => {
    expect(
      chooseWord({ ...DRAFT, direction: 'Type', keepNone: true }, 'out', 'OUT', ['OUT', 'IN']),
    ).toEqual({
      ...DRAFT,
      direction: 'Type',
      keepNone: true,
      outWord: 'OUT',
      inWord: 'IN',
    })
  })
})

describe('inLineOrder', () => {
  const row = (line: number): StatementRow => ({
    line,
    date: '2026-07-14',
    amount: '-1.00',
    description: 'Coffee',
    currency: 'CZK',
  })
  const neither: NeitherRow = {
    line: 3,
    date: '2026-07-15',
    description: 'Swap',
    word: 'NEUTRAL',
    why: 'direction',
  }

  test('puts a neither row back in its place by line', () => {
    expect(inLineOrder([row(2), row(4)], [neither]).map((one) => one.line)).toEqual([2, 3, 4])
  })
})

describe('the words Import shows', () => {
  const listRefused: WireFailure = { ok: false, error: 'AMOUNT_INVALID', detail: { amount: '1' } }
  const rowsRefused: WireFailure = { ok: false, error: 'DATE_INVALID', detail: { date: '1' } }

  test('an import into wise:czk with 2 left reads its account and count', () => {
    expect(openedLine({ account: 'wise:czk', left: 2 })).toBe('wise:czk · 2 left to sort')
  })

  test('an import with no account and 0 left says nothing is left to sort', () => {
    expect(openedLine({ account: null, left: 0 })).toBe(
      'an account not here yet · nothing left to sort',
    )
  })

  test('the list’s failure words come first while an import is open', () => {
    const listed = loadWords(listRefused, rowsRefused, true)
    expect(listed).toBe(wordsFor(listRefused))
    expect(listed).not.toBe(wordsFor(rowsRefused))
  })

  test('the rows’ failure words show while an import is open', () => {
    expect(loadWords(null, rowsRefused, true)).toBe(wordsFor(rowsRefused))
  })

  test('no failure words when the rows fail and no import is open', () => {
    expect(loadWords(null, rowsRefused, false)).toBeNull()
  })
})

describe('the paid columns', () => {
  test('sets a paid column beside the other roles', () => {
    expect(assign(DRAFT, 'paid', 'Spent')).toEqual({ ...DRAFT, paid: 'Spent' })
  })

  test('clears the paid column when Paid there is set to None, keeping Paid there in', () => {
    expect(assign({ ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }, 'paid', null)).toEqual({
      ...DRAFT,
      paidIn: 'Spent in',
    })
  })

  test('clears the paid-in column when Paid there in is set to None, keeping Paid there', () => {
    expect(assign({ ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }, 'paidIn', null)).toEqual({
      ...DRAFT,
      paid: 'Spent',
    })
  })

  test('clears the paid column when another role takes its column', () => {
    expect(assign({ ...DRAFT, paid: 'Spent' }, 'description', 'Spent')).toEqual({
      date: 'Date',
      amount: 'Amount',
      description: 'Spent',
    })
  })

  test('clears the paid-in column when another role takes its column', () => {
    expect(assign({ ...DRAFT, paidIn: 'Spent in' }, 'currency', 'Spent in')).toEqual({
      ...DRAFT,
      currency: 'Spent in',
    })
  })

  test('builds what a row paid into the mapping when both columns are picked', () => {
    expect(complete({ ...DRAFT, paid: 'Spent', paidIn: 'Spent in' }, false)).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
      paid: { amount: 'Spent', currency: 'Spent in' },
    })
  })

  test('leaves paid out of the mapping when only Paid there is picked', () => {
    const mapping = complete({ ...DRAFT, paid: 'Spent' }, false)
    expect(mapping).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(mapping).not.toHaveProperty('paid')
  })

  test('leaves paid out of the mapping when only Paid there in is picked', () => {
    const mapping = complete({ ...DRAFT, paidIn: 'Spent in' }, false)
    expect(mapping).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(mapping).not.toHaveProperty('paid')
  })

  test('says a paid code the app doesn’t know, naming the line', () => {
    expect(problemWords({ line: 5, why: 'currency', text: 'XYZ' }, 'CZK')).toBe(
      copy.imports.lines.currency(5, 'XYZ'),
    )
  })

  test('says a paid fits problem in its own currency, not the account’s', () => {
    expect(problemWords({ line: 6, why: 'fits', text: '1500.50', currency: 'JPY' }, 'CZK')).toBe(
      copy.imports.lines.fits(6, '1500.50', 'JPY'),
    )
  })
})

describe('the fee columns', () => {
  test('sets a fee column beside the other roles', () => {
    expect(assign(DRAFT, 'fee', 'Charge')).toEqual({ ...DRAFT, fee: 'Charge' })
  })

  test('clears the fee column and its answer when Fee is set to None, keeping Fee in', () => {
    expect(
      assign({ ...DRAFT, fee: 'Charge', feeIn: 'Charge in', feeOn: 'top' }, 'fee', null),
    ).toEqual({ ...DRAFT, feeIn: 'Charge in' })
  })

  test('clears the fee-in column when Fee in is set to None, keeping Fee and its answer', () => {
    expect(
      assign({ ...DRAFT, fee: 'Charge', feeIn: 'Charge in', feeOn: 'top' }, 'feeIn', null),
    ).toEqual({ ...DRAFT, fee: 'Charge', feeOn: 'top' })
  })

  test('clears the fee column and its answer when another role takes its column', () => {
    expect(assign({ ...DRAFT, fee: 'Charge', feeOn: 'top' }, 'description', 'Charge')).toEqual({
      date: 'Date',
      amount: 'Amount',
      description: 'Charge',
    })
  })

  test('clears the fee-in column when another role takes its column', () => {
    expect(assign({ ...DRAFT, feeIn: 'Charge in' }, 'currency', 'Charge in')).toEqual({
      ...DRAFT,
      currency: 'Charge in',
    })
  })

  test('keeps the fee answer when the Fee column changes', () => {
    expect(assign({ ...DRAFT, fee: 'Charge', feeOn: 'part' }, 'fee', 'Other')).toEqual({
      ...DRAFT,
      fee: 'Other',
      feeOn: 'part',
    })
  })

  test('leaves the mapping null while the fee answer is not picked', () => {
    expect(complete({ ...DRAFT, fee: 'Charge' }, false)).toBeNull()
  })

  test('builds a fee with no code column into the mapping when both are picked', () => {
    expect(complete({ ...DRAFT, fee: 'Charge', feeOn: 'top' }, false)).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
      fee: { amount: 'Charge', currency: null, on: 'top' },
    })
  })

  test('builds a part-of fee with its code column into the mapping', () => {
    const mapping = complete({ ...DRAFT, fee: 'Charge', feeIn: 'Charge in', feeOn: 'part' }, false)
    expect(mapping?.fee).toEqual({ amount: 'Charge', currency: 'Charge in', on: 'part' })
  })

  test('leaves fee out of the mapping when only Fee in is picked', () => {
    const mapping = complete({ ...DRAFT, feeIn: 'Charge in' }, false)
    expect(mapping).toEqual({
      date: 'Date',
      amount: { kind: 'signed', column: 'Amount' },
      description: 'Description',
      currency: null,
    })
    expect(mapping).not.toHaveProperty('fee')
  })

  test('says a part-of fee not less than its amount, naming the line', () => {
    expect(problemWords({ line: 5, why: 'fee', text: '61.40' }, 'CZK')).toBe(
      copy.imports.lines.fee(5, '61.40'),
    )
  })
})
