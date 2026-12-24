import { describe, expect, test } from 'vitest'
import { bankFormatOf, bankFormatRows } from './bank-format-rows'
import { aBankFormat } from './bank-formats.fixtures'

const ACCOUNT_ID = '00000000-0000-4000-8000-000000000002'
const OTHER_ID = '00000000-0000-4000-8000-000000000003'
const VERSION = { wallMs: Date.UTC(2026, 9, 29, 12), counter: 0, deviceId: '0123456789abcdef' }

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

  test('a bank format fills its status, paid, fee and byCurrency columns and comes back', () => {
    const v = {
      doc: aBankFormat(ACCOUNT_ID, {
        header: ['Date', 'Amount', 'Description', 'Code', 'State', 'Got', 'Got in', 'Charge'],
        currency: 'Code',
        status: { column: 'State', through: ['DONE'], leftOut: ['VOID'] },
        paid: { amount: 'Got', currency: 'Got in' },
        fee: { amount: 'Charge', currency: null, on: 'part' },
        byCurrency: [{ currency: 'EUR', accountId: OTHER_ID }],
      }),
      version: VERSION,
    }
    expect(bankFormatRows(v).bankFormat).toMatchObject({
      status: '{"column":"State","through":["DONE"],"leftOut":["VOID"]}',
      paid: '{"amount":"Got","currency":"Got in"}',
      fee: '{"amount":"Charge","currency":null,"on":"part"}',
      byCurrency: `[{"currency":"EUR","accountId":"${OTHER_ID}"}]`,
    })
    expect(bankFormatOf(bankFormatRows(v).bankFormat)).toStrictEqual(v)
  })

  test('a format with status, paid and fee null stores SQL null and byCurrency [] and comes back', () => {
    const v = { doc: aBankFormat(ACCOUNT_ID), version: VERSION }
    const row = bankFormatRows(v).bankFormat
    expect(row.status).toBeNull()
    expect(row.paid).toBeNull()
    expect(row.fee).toBeNull()
    expect(row.byCurrency).toBe('[]')
    expect(bankFormatOf(row)).toStrictEqual(v)
  })

  test.each([
    ['header', '["Date",1]'],
    ['date', '{"kind":"dayFirst","column":"Date"}'],
    ['amount', '{"kind":"debitCredit","column":"Amount"}'],
    // Not JSON at all: JSON.parse's own error would quote the stored text.
    ['amount', '{"kind":secret'],
    ['status', '{'],
    ['paid', '{'],
    ['fee', '{'],
    ['byCurrency', '{'],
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
