import { describe, expect, it } from 'vitest'
import { type BankFormatDoc, DOCUMENT_TYPES, readDocument } from './documents'
import { A, C, IMPORTED, MANUAL, SYSTEM, UUID } from './documents.fixtures'
import { failure } from './outcome'

const B = '697100f4-7ad0-4d4c-bc61-b61abbf3dd6f'

const BANK_FORMAT: BankFormatDoc = {
  type: 'bankFormat',
  id: UUID,
  accountId: A,
  header: ['Date', 'Amount', 'Description', 'Currency'],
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
}

const FULL_FORMAT: BankFormatDoc = {
  ...BANK_FORMAT,
  header: [
    'Settled on',
    'Paid out',
    'Way',
    'Memo',
    'Code',
    'State',
    'Got',
    'Got in',
    'Charge',
    'Charge in',
  ],
  date: { kind: 'iso', column: 'Settled on' },
  amount: {
    kind: 'direction',
    column: 'Paid out',
    direction: 'Way',
    outWord: 'SENT',
    inWord: 'GOT',
    moveWord: 'SWAP',
    leftOut: ['HELD'],
  },
  description: 'Memo',
  currency: 'Code',
  status: { column: 'State', through: ['DONE'], leftOut: ['VOID'] },
  paid: { amount: 'Got', currency: 'Got in' },
  fee: { amount: 'Charge', currency: 'Charge in', on: 'part' },
  byCurrency: [{ currency: 'EUR', accountId: B }],
}

/** Read by the word in Way: SENT is money out. */
const BY_WAY = {
  kind: 'direction' as const,
  column: 'Amount',
  direction: 'Way',
  outWord: 'SENT',
  inWord: null,
  moveWord: null,
  leftOut: [],
}

/** The header BY_WAY reads, with a State column too. */
const WAY_HEADER = ['Date', 'Amount', 'Way', 'Description', 'State']

const MALFORMED = (path: string, issue: string) => ({
  ok: false,
  failure: { code: 'DOCUMENT_MALFORMED', details: { path, issue } },
})

describe('readDocument of a bank format', () => {
  it('reads a bank format as it came, with or without a currency column', () => {
    expect(readDocument(BANK_FORMAT)).toStrictEqual({ ok: true, value: BANK_FORMAT })
    expect(readDocument({ ...BANK_FORMAT, currency: 'Currency' })).toStrictEqual({
      ok: true,
      value: { ...BANK_FORMAT, currency: 'Currency' },
    })
  })

  it('reads a system origin and refuses an imported one', () => {
    expect(readDocument({ ...BANK_FORMAT, origin: SYSTEM })).toStrictEqual({
      ok: true,
      value: { ...BANK_FORMAT, origin: SYSTEM },
    })
    expect(readDocument({ ...BANK_FORMAT, origin: IMPORTED })).toStrictEqual(
      MALFORMED('origin.source', 'invalid_union'),
    )
  })

  it('refuses an amount layout it does not know', () => {
    expect(
      readDocument({ ...BANK_FORMAT, amount: { kind: 'debitCredit', column: 'Amount' } }),
    ).toStrictEqual(MALFORMED('amount.kind', 'invalid_union'))
  })

  it('refuses a date layout it does not know', () => {
    expect(
      readDocument({ ...BANK_FORMAT, date: { kind: 'dayFirst', column: 'Date' } }),
    ).toStrictEqual(MALFORMED('date.kind', 'invalid_union'))
  })

  it('refuses an extra field on the format or its amount layout', () => {
    expect(readDocument({ ...BANK_FORMAT, name: 'TD chequing' })).toStrictEqual(
      MALFORMED('name', 'unrecognized_keys'),
    )
    expect(
      readDocument({ ...BANK_FORMAT, amount: { kind: 'signed', column: 'Amount', sign: 'out' } }),
    ).toStrictEqual(MALFORMED('amount.sign', 'unrecognized_keys'))
  })

  it.each([
    ['amount', { amount: { kind: 'signed', column: '' } }, 'amount.column'],
    ['date', { date: { kind: 'iso', column: '' } }, 'date.column'],
    ['description', { description: '' }, 'description'],
    ['currency', { currency: '' }, 'currency'],
  ])('refuses a mapped %s column with no name', (_role, fields, path) => {
    const header = ['Date', 'Amount', 'Description', '']
    expect(readDocument({ ...BANK_FORMAT, header, ...fields })).toStrictEqual(
      MALFORMED(path, 'too_small'),
    )
  })

  it.each([
    [
      'date',
      { date: { kind: 'iso', column: 'Date', order: 'ymd' } },
      'date.order',
      'unrecognized_keys',
    ],
    ['accountId', { accountId: 'cash' }, 'accountId', 'invalid_format'],
    ['id', { id: 'x' }, 'id', 'invalid_format'],
    ['description', { description: '\uD83D' }, 'description', 'invalid_format'],
    ['currency', { currency: '\uD83D' }, 'currency', 'invalid_format'],
    ['deletedAt', { deletedAt: -1 }, 'deletedAt', 'too_small'],
  ])('refuses a value outside its %s bound', (_name, fields, path, issue) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(MALFORMED(path, issue))
  })

  it('refuses a header name that is not well-formed text', () => {
    expect(
      readDocument({ ...BANK_FORMAT, header: ['Date', 'Amount', 'Description', '\uD83D'] }),
    ).toStrictEqual(MALFORMED('header.3', 'invalid_format'))
  })

  it.each([
    ['date', { date: { kind: 'iso', column: 'When' } }, 'When'],
    ['amount', { amount: { kind: 'signed', column: 'Total' } }, 'Total'],
    ['description', { description: 'Memo' }, 'Memo'],
    ['currency', { currency: 'CCY' }, 'CCY'],
    ['date and currency', { date: { kind: 'iso', column: 'When' }, currency: 'CCY' }, 'When'],
  ])('refuses a mapped %s column its header lacks', (_role, fields, column) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_MISSING', { column }),
    )
  })

  it('compares a mapped column with its header as written', () => {
    const lower = { ...BANK_FORMAT, header: ['date', 'Amount', 'Description'] }
    expect(readDocument(lower)).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_MISSING', { column: 'Date' }),
    )
  })

  it('refuses a header name written twice, before checking columns', () => {
    const repeated = { ...BANK_FORMAT, header: ['Date', 'Amount', 'Amount'] }
    expect(readDocument(repeated)).toStrictEqual(
      failure('BANK_FORMAT_HEADER_REPEATED', { name: 'Amount' }),
    )
  })

  it.each([
    ['amount', { amount: { kind: 'signed', column: 'Date' } }, 'Date'],
    ['description', { description: 'Amount' }, 'Amount'],
    ['currency', { currency: 'Description' }, 'Description'],
  ])('refuses a column a later role maps again: %s', (_role, fields, column) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_REPEATED', { column }),
    )
  })

  it('refuses a reused column before a later role is missing', () => {
    const reused = {
      ...BANK_FORMAT,
      header: ['Date', 'Amount', 'Description'],
      amount: { kind: 'signed' as const, column: 'Date' },
      currency: 'CCY',
    }
    expect(readDocument(reused)).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_REPEATED', { column: 'Date' }),
    )
  })

  it('keeps blank header names and never counts them as repeated', () => {
    const blanks = { ...BANK_FORMAT, header: ['Date', 'Amount', 'Description', '', ''] }
    expect(readDocument(blanks)).toStrictEqual({ ok: true, value: blanks })
  })

  it("a bank format's tombstone sets deletedAt, keeps all else, and reads", () => {
    const tombstoned = DOCUMENT_TYPES.bankFormat.tombstone(BANK_FORMAT, 1700)
    expect(tombstoned).toStrictEqual({ ...BANK_FORMAT, deletedAt: 1700 })
    expect(readDocument(tombstoned)).toStrictEqual({ ok: true, value: tombstoned })
  })

  it('a bank format is read back without change from its JSON text', () => {
    const withCurrency = { ...BANK_FORMAT, currency: 'Currency' }
    expect(readDocument(JSON.parse(JSON.stringify(withCurrency)))).toStrictEqual({
      ok: true,
      value: withCurrency,
    })
  })

  it('reads a format with a direction amount, a status, paid, fee and byCurrency as it came', () => {
    expect(readDocument(FULL_FORMAT)).toStrictEqual({ ok: true, value: FULL_FORMAT })
  })

  it('reads a liability amount as it came', () => {
    const owed = {
      ...BANK_FORMAT,
      amount: { kind: 'liability' as const, column: 'Amount' },
    }
    expect(readDocument(owed)).toStrictEqual({ ok: true, value: owed })
  })

  it('refuses a format without byCurrency: no field is optional', () => {
    const { byCurrency: _byCurrency, ...without } = BANK_FORMAT
    expect(readDocument(without)).toStrictEqual(MALFORMED('byCurrency', 'invalid_type'))
  })

  it('refuses an extra key on a status', () => {
    const extra = {
      ...FULL_FORMAT,
      status: { ...FULL_FORMAT.status, sign: 'out' },
    }
    expect(readDocument(extra)).toStrictEqual(MALFORMED('status.sign', 'unrecognized_keys'))
  })

  it('refuses a fee whose on is not top or part', () => {
    const bad = { ...FULL_FORMAT, fee: { ...FULL_FORMAT.fee, on: 'inside' } }
    expect(readDocument(bad)).toStrictEqual(MALFORMED('fee.on', 'invalid_value'))
  })

  it('refuses a blank word in a direction leftOut', () => {
    const bad = {
      ...FULL_FORMAT,
      amount: { ...FULL_FORMAT.amount, leftOut: [''] },
    }
    expect(readDocument(bad)).toStrictEqual(MALFORMED('amount.leftOut.0', 'too_small'))
  })

  it.each([
    ['status', { status: { column: 'State', through: ['DONE'], leftOut: [] } }, 'State'],
    ['paid amount', { paid: { amount: 'Got', currency: 'Currency' } }, 'Got'],
    ['paid currency', { paid: { amount: 'Currency', currency: 'Got in' } }, 'Got in'],
    ['fee amount', { fee: { amount: 'Charge', currency: null, on: 'top' as const } }, 'Charge'],
    [
      'fee currency',
      { fee: { amount: 'Currency', currency: 'Charge in', on: 'top' as const } },
      'Charge in',
    ],
    ['direction', { amount: BY_WAY }, 'Way'],
  ])('refuses a new mapped %s column its header lacks', (_role, fields, column) => {
    expect(readDocument({ ...BANK_FORMAT, ...fields })).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_MISSING', { column }),
    )
  })

  it('refuses a fee column the amount already maps, and a status column the direction maps', () => {
    const feeRepeats = {
      ...BANK_FORMAT,
      fee: { amount: 'Amount', currency: null, on: 'top' as const },
    }
    expect(readDocument(feeRepeats)).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_REPEATED', { column: 'Amount' }),
    )
    const statusRepeats = {
      ...BANK_FORMAT,
      header: WAY_HEADER,
      amount: BY_WAY,
      status: { column: 'Way', through: ['DONE'], leftOut: [] },
    }
    expect(readDocument(statusRepeats)).toStrictEqual(
      failure('BANK_FORMAT_COLUMN_REPEATED', { column: 'Way' }),
    )
  })

  it('refuses a word with two roles in one column, ignoring case, but not across columns', () => {
    const direction = {
      ...BANK_FORMAT,
      header: WAY_HEADER,
      amount: { ...BY_WAY, leftOut: ['sent'] },
    }
    expect(readDocument(direction)).toStrictEqual(
      failure('BANK_FORMAT_WORD_REPEATED', { word: 'sent' }),
    )
    const inAgain = { ...direction, amount: { ...BY_WAY, inWord: 'GOT', leftOut: ['got'] } }
    expect(readDocument(inAgain)).toStrictEqual(
      failure('BANK_FORMAT_WORD_REPEATED', { word: 'got' }),
    )
    const moveAgain = { ...direction, amount: { ...BY_WAY, moveWord: 'Sent' } }
    expect(readDocument(moveAgain)).toStrictEqual(
      failure('BANK_FORMAT_WORD_REPEATED', { word: 'Sent' }),
    )
    const status = {
      ...BANK_FORMAT,
      header: WAY_HEADER,
      status: { column: 'State', through: ['DONE'], leftOut: ['Done'] },
    }
    expect(readDocument(status)).toStrictEqual(
      failure('BANK_FORMAT_WORD_REPEATED', { word: 'Done' }),
    )
    const both = {
      ...BANK_FORMAT,
      header: WAY_HEADER,
      amount: BY_WAY,
      status: { column: 'State', through: ['sent'], leftOut: [] },
    }
    expect(readDocument(both)).toStrictEqual({ ok: true, value: both })
  })

  it('refuses a byCurrency currency the app does not know', () => {
    const unknown = { ...FULL_FORMAT, byCurrency: [{ currency: 'XXQ', accountId: B }] }
    expect(readDocument(unknown)).toStrictEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: 'XXQ' }),
    )
  })

  it('refuses a byCurrency currency or account listed twice, or Into listed in it', () => {
    const accountTwice = {
      ...FULL_FORMAT,
      byCurrency: [
        { currency: 'EUR', accountId: B },
        { currency: 'USD', accountId: B },
      ],
    }
    expect(readDocument(accountTwice)).toStrictEqual(
      failure('BANK_FORMAT_ACCOUNT_REPEATED', { accountId: B }),
    )
    const currencyTwice = {
      ...FULL_FORMAT,
      byCurrency: [
        { currency: 'EUR', accountId: B },
        { currency: 'EUR', accountId: C },
      ],
    }
    expect(readDocument(currencyTwice)).toStrictEqual(
      failure('BANK_FORMAT_ACCOUNT_REPEATED', { accountId: C }),
    )
    const intoListed = {
      ...FULL_FORMAT,
      byCurrency: [{ currency: 'EUR', accountId: A }],
    }
    expect(readDocument(intoListed)).toStrictEqual(
      failure('BANK_FORMAT_ACCOUNT_REPEATED', { accountId: A }),
    )
  })
})
