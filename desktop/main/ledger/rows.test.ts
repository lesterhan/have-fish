import type { AccountDoc, TransactionDoc } from '@have-fish/core/documents'
import type { Versioned } from '@have-fish/core/versioned'
import { describe, expect, test } from 'vitest'
import { aBalanceCheck } from './balance-checks.fixtures'
import { aBankFormat } from './bank-formats.fixtures'
import { aRate, aSetting } from './fixtures'
import { anImport } from './imports.fixtures'
import {
  accountOf,
  accountRows,
  balanceCheckOf,
  balanceCheckRows,
  bankFormatOf,
  bankFormatRows,
  importOf,
  importRows,
  rateOf,
  rateRows,
  settingRows,
  transactionOf,
  transactionRows,
} from './rows'

const SPEND_ID = '00000000-0000-4000-8000-000000000001'
const IMPORT_ID = '00000000-0000-4000-8000-0000000000b1'
const FORMAT_ID = '00000000-0000-4000-8000-0000000000b2'
const ACCOUNT_ID = '00000000-0000-4000-8000-000000000002'
const CARD = '00000000-0000-4000-8000-0000000000a1'
const GROCERIES = '00000000-0000-4000-8000-0000000000a2'
const CONVERSION = '00000000-0000-4000-8000-0000000000a3'
const RULE_ID = '00000000-0000-4000-8000-0000000000c1'
const VERSION = { wallMs: Date.UTC(2026, 9, 29, 12), counter: 0, deviceId: '0123456789abcdef' }
const MADE = { createdAt: Date.UTC(2026, 9, 28, 9), deviceId: 'feedfacecafebeef' }
const MANUAL = { source: 'manual', ...MADE } as const
const IMPORTED = {
  source: 'import',
  ...MADE,
  file: 'td-oct.csv',
  line: 15,
  text: 'Alp**Mannerswudaokou',
  importId: IMPORT_ID,
} as const

const SPEND: Versioned<TransactionDoc> = {
  doc: {
    type: 'transaction',
    id: SPEND_ID,
    date: '2026-10-29',
    description: 'Groceries',
    postings: [
      { accountId: CARD, amount: '-12.50', currency: 'CAD' },
      { accountId: GROCERIES, amount: '12.50', currency: 'CAD' },
    ],
    ruleId: null,
    deletedAt: null,
    origin: MANUAL,
  },
  version: VERSION,
}

const ACCOUNT: Versioned<AccountDoc> = {
  doc: {
    type: 'account',
    id: ACCOUNT_ID,
    path: 'assets:CASH',
    kind: 'cash',
    currency: null,
    deletedAt: null,
    origin: { source: 'system', ...MADE },
  },
  version: VERSION,
}

describe('transactionRows and accountRows', () => {
  test('a two-leg spend is a transaction row and a posting row per leg, in order', () => {
    expect(transactionRows(SPEND)).toEqual({
      transaction: {
        id: SPEND_ID,
        date: '2026-10-29',
        description: 'Groceries',
        ruleId: null,
        deletedAt: null,
        version: '2026-10-29T12:00:00.000Z-0000-0123456789abcdef',
        originSource: 'manual',
        originCreatedAt: MADE.createdAt,
        originDeviceId: 'feedfacecafebeef',
        originFile: null,
        originLine: null,
        originText: null,
        originImportId: null,
      },
      postings: [
        {
          transactionId: SPEND_ID,
          position: 0,
          accountId: CARD,
          amountCents: -1250,
          currency: 'CAD',
        },
        {
          transactionId: SPEND_ID,
          position: 1,
          accountId: GROCERIES,
          amountCents: 1250,
          currency: 'CAD',
        },
      ],
    })
  })

  test("a rule's mark fills its column and comes back from it", () => {
    const v = { ...SPEND, doc: { ...SPEND.doc, ruleId: RULE_ID } }
    const { transaction, postings } = transactionRows(v)
    expect(transaction.ruleId).toBe(RULE_ID)
    expect(transactionOf(transaction, postings)).toEqual(v)
  })

  test('account pathKey is lowercased, path is unchanged', () => {
    expect(accountRows(ACCOUNT)).toEqual({
      account: {
        id: ACCOUNT_ID,
        deletedAt: null,
        path: 'assets:CASH',
        kind: 'cash',
        currency: null,
        version: '2026-10-29T12:00:00.000Z-0000-0123456789abcdef',
        pathKey: 'assets:cash',
        originSource: 'system',
        originCreatedAt: MADE.createdAt,
        originDeviceId: 'feedfacecafebeef',
        originFile: null,
        originLine: null,
        originText: null,
        originImportId: null,
      },
    })
  })

  test("an import's file, line, text and import fill their columns", () => {
    const { transaction } = transactionRows({ ...SPEND, doc: { ...SPEND.doc, origin: IMPORTED } })
    expect(transaction).toMatchObject({
      originSource: 'import',
      originCreatedAt: MADE.createdAt,
      originDeviceId: 'feedfacecafebeef',
      originFile: 'td-oct.csv',
      originLine: 15,
      originText: 'Alp**Mannerswudaokou',
      originImportId: IMPORT_ID,
    })
  })
})

describe('transactionOf and accountOf', () => {
  test('transaction round trip does not change a document', () => {
    const { transaction, postings } = transactionRows(SPEND)
    expect(transactionOf(transaction, postings)).toEqual(SPEND)
  })

  test.each([
    ['manual', MANUAL],
    ['import', IMPORTED],
    ['system', { source: 'system', ...MADE } as const],
  ])('a %s transaction comes back as it went in', (_title, origin) => {
    const spend = { ...SPEND, doc: { ...SPEND.doc, origin } }
    const { transaction, postings } = transactionRows(spend)
    expect(transactionOf(transaction, postings)).toEqual(spend)
  })

  test('account round trip does not change a document', () => {
    const { account } = accountRows(ACCOUNT)
    expect(accountOf(account)).toEqual(ACCOUNT)
  })

  test('a locked account keeps its currency in its column', () => {
    const locked = { ...ACCOUNT, doc: { ...ACCOUNT.doc, currency: 'CAD' } }
    const { account } = accountRows(locked)
    expect(account.currency).toBe('CAD')
    expect(accountOf(account)).toEqual(locked)
  })

  test('tombstoned doc has no postings, return unchanged', () => {
    const deletedAt = Date.UTC(2026, 9, 30)
    const tombstonedDoc = {
      ...SPEND.doc,
      deletedAt,
      postings: [],
    }
    const tombstonedSpend = {
      ...SPEND,
      doc: tombstonedDoc,
    }
    const { transaction, postings } = transactionRows(tombstonedSpend)
    const doc = transactionOf(transaction, postings)
    expect(doc).toEqual({ doc: tombstonedDoc, version: VERSION })
    expect(postings).toEqual([])
  })

  test('tombstoned account has deletedAt', () => {
    const deletedAt = Date.UTC(2026, 9, 30)
    const tombstonedDoc = {
      ...ACCOUNT.doc,
      deletedAt,
    }
    const tombstonedAccount = {
      ...ACCOUNT,
      doc: tombstonedDoc,
    }
    const { account } = accountRows(tombstonedAccount)
    const doc = accountOf(account)
    expect(doc).toEqual({ doc: tombstonedDoc, version: VERSION })
  })

  test('a four-leg conversion with no description comes back as it went in', () => {
    const conversion: Versioned<TransactionDoc> = {
      ...SPEND,
      doc: {
        ...SPEND.doc,
        description: '',
        postings: [
          { accountId: CARD, amount: '-13.70', currency: 'CAD' },
          { accountId: CONVERSION, amount: '13.70', currency: 'CAD' },
          { accountId: CONVERSION, amount: '-10.00', currency: 'USD' },
          { accountId: GROCERIES, amount: '10.00', currency: 'USD' },
        ],
      },
    }
    const { transaction, postings } = transactionRows(conversion)
    expect(transaction.description).toBe('')
    expect(transactionOf(transaction, postings)).toEqual(conversion)
  })

  test('postings come back in position order, whatever order the rows arrive in', () => {
    const { transaction, postings } = transactionRows(SPEND)
    expect(transactionOf(transaction, postings.toReversed())).toEqual(SPEND)
  })

  test('a row whose version does not parse is refused, naming the row', () => {
    const { transaction, postings } = transactionRows(SPEND)
    expect(() => transactionOf({ ...transaction, version: 'not a version' }, postings)).toThrow(
      `${SPEND_ID} has "not a version"`,
    )
    const { account } = accountRows(ACCOUNT)
    expect(() => accountOf({ ...account, version: '' })).toThrow(`${ACCOUNT_ID} has ""`)
  })

  test('an imported row without its file, line, text or import is refused, naming the row', () => {
    const { transaction, postings } = transactionRows({
      ...SPEND,
      doc: { ...SPEND.doc, origin: IMPORTED },
    })
    for (const missing of ['originFile', 'originLine', 'originText', 'originImportId'] as const) {
      expect(() => transactionOf({ ...transaction, [missing]: null }, postings)).toThrow(
        `${SPEND_ID} is an import without its file, line, text or import`,
      )
    }
  })

  test('an account row that says it was imported is refused, naming the row', () => {
    const { account } = accountRows(ACCOUNT)
    expect(() => accountOf({ ...account, originSource: 'import' })).toThrow(
      `${ACCOUNT_ID} is imported`,
    )
  })
})

describe('rateRows and rateOf', () => {
  test('a rate round trip does not change a document', () => {
    expect(rateOf(rateRows({ doc: aRate(), version: VERSION }).rate)).toEqual({
      doc: aRate(),
      version: VERSION,
    })
  })

  test('a rate keeps its pair in fromCurrency and toCurrency', () => {
    expect(rateRows({ doc: aRate(), version: VERSION }).rate).toMatchObject({
      fromCurrency: 'CAD',
      toCurrency: 'JPY',
    })
  })
})

describe('settingRows and settingOf', () => {
  test('a home currency is a row named for its setting, holding what was chosen', () => {
    expect(settingRows({ doc: aSetting(), version: VERSION }).setting).toMatchObject({
      name: 'homeCurrency',
      chosen: 'CAD',
    })
  })
})

describe('importRows and importOf', () => {
  test('an import fills its row and comes back as it went in', () => {
    const v = { doc: anImport({ formatId: FORMAT_ID }), version: VERSION }
    const { import: row } = importRows(v)
    expect(row).toMatchObject({
      fromDate: '2026-10-01',
      toDate: '2026-10-31',
      formatId: FORMAT_ID,
      state: 'open',
      originImportId: null,
    })
    expect(importOf(row)).toEqual(v)
  })

  test('an import row that says it was imported is refused, naming the row', () => {
    const { import: row } = importRows({ doc: anImport(), version: VERSION })
    expect(() => importOf({ ...row, originSource: 'import' })).toThrow(`${row.id} is imported`)
  })
})

describe('bankFormatRows and bankFormatOf', () => {
  test('a bank format fills its row and comes back as it went in', () => {
    const v = {
      doc: aBankFormat(ACCOUNT_ID, {
        currency: 'Currency',
        header: ['Date', 'Amount', 'Description', 'Currency'],
      }),
      version: VERSION,
    }
    expect(bankFormatRows(v).bankFormat).toMatchObject({
      header: '["Date","Amount","Description","Currency"]',
      date: '{"kind":"iso","column":"Date"}',
      amount: '{"kind":"signed","column":"Amount"}',
      currency: 'Currency',
    })
    expect(bankFormatOf(bankFormatRows(v).bankFormat)).toStrictEqual(v)
  })

  test('keeps the header in its order, blank name and all', () => {
    const doc = aBankFormat(ACCOUNT_ID, { header: ['Description', 'Date', '', 'Amount'] })
    const v = { doc, version: VERSION }
    expect(bankFormatOf(bankFormatRows(v).bankFormat)).toStrictEqual(v)
  })

  test.each([
    ['header', '["Date",1]'],
    ['date', '{"kind":"dayFirst","column":"Date"}'],
    ['amount', '{"kind":"debitCredit","column":"Amount"}'],
    // Not JSON at all: JSON.parse's own error would quote the stored text.
    ['amount', '{"kind":secret'],
  ] as const)(
    'a row whose %s column does not read is refused, naming its id and column',
    (column, bad) => {
      const { bankFormat: row } = bankFormatRows({
        doc: aBankFormat(ACCOUNT_ID),
        version: VERSION,
      })
      const broken = { ...row, [column]: bad }
      expect(() => bankFormatOf(broken)).toThrow(
        new Error(`Could not read bank format: ${row.id} has an unreadable ${column}`),
      )
    },
  )

  test('a bank format row that says it was imported is refused, naming the row', () => {
    const { bankFormat: row } = bankFormatRows({
      doc: aBankFormat(ACCOUNT_ID),
      version: VERSION,
    })
    expect(() => bankFormatOf({ ...row, originSource: 'import' })).toThrow(`${row.id} is imported`)
  })
})

describe('balanceCheckRows and balanceCheckOf', () => {
  test('a balance check fills its row and comes back as it went in', () => {
    const v = { doc: aBalanceCheck(ACCOUNT_ID), version: VERSION }
    const row = balanceCheckRows(v).balanceCheck
    expect(row).toMatchObject({
      accountId: ACCOUNT_ID,
      date: '2026-10-31',
      amount: '1234.56',
      currency: 'CAD',
      originImportId: null,
    })
    expect(balanceCheckOf(row)).toEqual(v)
  })

  test('a balance check row that says it was imported is refused, naming the row', () => {
    const { balanceCheck: row } = balanceCheckRows({
      doc: aBalanceCheck(ACCOUNT_ID),
      version: VERSION,
    })
    expect(() => balanceCheckOf({ ...row, originSource: 'import' })).toThrow(
      `${row.id} is imported`,
    )
  })
})
