import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DOCUMENT_TYPES, type RateDoc } from '@have-fish/core/documents'
import { describe, expect, test, vi } from 'vitest'
import { currenciesPostedTo } from './account-checks'
import { applyLocal, applyReceived } from './apply'
import { aBankFormat } from './bank-formats.fixtures'
import { STORED_TYPES } from './document-types'
import { anAccount, aRate, aSetting, aSpend, NOW, ok, tempLedger, tombstoneOf } from './fixtures'
import { anImport, importedFrom } from './imports.fixtures'
import { getDocument, putDocument } from './store'

const VERSION = { wallMs: NOW, counter: 0, deviceId: 'a1b2c3d4e5f60718' }

describe('STORED_TYPES', () => {
  test("has an entry for each of DOCUMENT_TYPES's types, and no other", () => {
    expect(Object.keys(STORED_TYPES).sort()).toEqual(Object.keys(DOCUMENT_TYPES).sort())
  })

  test('putDocument and getDocument round trip each type through its entry', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const spend = aSpend(cash.id, anAccount().id)
    for (const doc of [cash, spend, aRate(), aSetting(), anImport(), aBankFormat(cash.id)]) {
      const put = vi.spyOn(STORED_TYPES[doc.type], 'put')
      const get = vi.spyOn(STORED_TYPES[doc.type], 'get')
      putDocument(ledger.db, { doc, version: VERSION })
      expect(getDocument(ledger.db, doc.type, doc.id)).toEqual({ doc, version: VERSION })
      expect(put).toHaveBeenCalledOnce()
      expect(get).toHaveBeenCalledOnce()
    }
    vi.restoreAllMocks()
  })

  test("a transaction's checkEach refuses an account missing, deleted, or locked to another currency", () => {
    const ledger = tempLedger()
    const gone = anAccount({ deletedAt: NOW })
    const card = anAccount({ path: 'liabilities:card', kind: 'card', currency: 'CAD' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    ok(applyLocal(ledger, [gone, card, food], NOW))
    const { checkEach } = STORED_TYPES.transaction
    const missing = anAccount().id

    expect(checkEach(ledger.db, aSpend(missing, food.id))).toEqual({
      code: 'ACCOUNT_NOT_FOUND',
      details: { accountId: missing },
    })
    expect(checkEach(ledger.db, aSpend(gone.id, food.id))).toEqual({
      code: 'ACCOUNT_DELETED',
      details: { accountId: gone.id },
    })
    const euros = aSpend(card.id, food.id)
    euros.postings = euros.postings.map((p) => ({ ...p, currency: 'EUR' }))
    expect(checkEach(ledger.db, euros)).toEqual({
      code: 'ACCOUNT_CURRENCY_LOCKED',
      details: { accountId: card.id, currency: 'EUR', locked: 'CAD' },
    })
  })

  test("an account's checkEach passes any account", () => {
    const ledger = tempLedger()
    const { checkEach } = STORED_TYPES.account
    expect(checkEach(ledger.db, anAccount())).toBeNull()
    expect(checkEach(ledger.db, anAccount({ deletedAt: NOW, currency: 'EUR' }))).toBeNull()
  })

  test("an account's checkBatch refuses one in use or holding other currencies, and passes one deleted with its transactions", () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spend = aSpend(cash.id, food.id)
    ok(applyLocal(ledger, [cash, food, spend], NOW))
    const { checkBatch } = STORED_TYPES.account
    const deleted = { ...food, deletedAt: NOW }

    expect(checkBatch(ledger.db, [{ at: 1, doc: deleted, previous: food }])).toEqual({
      at: 1,
      code: 'ACCOUNT_IN_USE',
      details: { accountId: food.id, transactions: 1 },
    })
    const locked = { ...cash, currency: 'EUR' }
    expect(checkBatch(ledger.db, [{ at: 2, doc: locked, previous: cash }])).toEqual({
      at: 2,
      code: 'ACCOUNT_HOLDS_OTHER_CURRENCIES',
      details: { accountId: cash.id, currencies: ['CAD'] },
    })
    putDocument(ledger.db, { doc: tombstoneOf(spend), version: VERSION })
    expect(checkBatch(ledger.db, [{ at: 1, doc: deleted, previous: food }])).toBeNull()
  })

  test("a rate's checkEach refuses one whose id isn't the one derived from it", () => {
    const ledger = tempLedger()
    const { checkEach } = STORED_TYPES.rate
    const id = '00000000-0000-4000-8000-000000000001'
    expect(checkEach(ledger.db, { ...aRate(), id })).toEqual({
      code: 'RATE_ID_MISMATCH',
      details: { id },
    })
    expect(checkEach(ledger.db, aRate())).toBeNull()
  })

  test("the day's rate typed again, the other way round, replaces it", () => {
    const ledger = tempLedger()
    const typed = aRate()
    const again = aRate({ from: 'JPY', to: 'CAD', rate: '0.00905' })
    ok(applyLocal(ledger, [typed], NOW))
    ok(applyLocal(ledger, [again], NOW))
    expect(again.id).toBe(typed.id)
    expect(getDocument(ledger.db, 'rate', typed.id)?.doc).toEqual(again)
    expect(ledger.db.prepare('SELECT count(*) FROM rates').pluck().get()).toBe(1)
  })

  test('a removed rate typed again is live at its new rate', () => {
    const ledger = tempLedger()
    const typed = aRate()
    ok(applyLocal(ledger, [typed], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.rate.tombstone(typed, NOW)], NOW))
    expect(getDocument(ledger.db, 'rate', typed.id)?.doc.deletedAt).toBe(NOW)
    ok(applyLocal(ledger, [aRate({ rate: '111' })], NOW))
    expect(getDocument(ledger.db, 'rate', typed.id)?.doc).toEqual<RateDoc>({
      ...typed,
      rate: '111',
    })
  })

  test("a setting's checkEach refuses one whose id isn't the one its name derives", () => {
    const ledger = tempLedger()
    const { checkEach } = STORED_TYPES.setting
    const id = '00000000-0000-4000-8000-000000000001'
    expect(checkEach(ledger.db, { ...aSetting(), id })).toEqual({
      code: 'SETTING_ID_MISMATCH',
      details: { id },
    })
    expect(checkEach(ledger.db, aSetting())).toBeNull()
  })

  test('a home currency chosen again replaces what was chosen', () => {
    const ledger = tempLedger()
    const chosen = aSetting()
    const again = aSetting({ chosen: 'EUR' })
    ok(applyLocal(ledger, [chosen], NOW))
    ok(applyLocal(ledger, [again], NOW))
    expect(again.id).toBe(chosen.id)
    expect(getDocument(ledger.db, 'setting', chosen.id)?.doc).toEqual(again)
    expect(ledger.db.prepare('SELECT count(*) FROM settings').pluck().get()).toBe(1)
  })

  test('a removed setting chosen again is live at its new value', () => {
    const ledger = tempLedger()
    const chosen = aSetting()
    ok(applyLocal(ledger, [chosen], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.setting.tombstone(chosen, NOW)], NOW))
    expect(getDocument(ledger.db, 'setting', chosen.id)?.doc.deletedAt).toBe(NOW)
    ok(applyLocal(ledger, [aSetting({ chosen: 'JPY' })], NOW))
    expect(getDocument(ledger.db, 'setting', chosen.id)?.doc).toEqual({
      ...chosen,
      chosen: 'JPY',
      deletedAt: null,
    })
  })

  test('an import is stored without its account', () => {
    const ledger = tempLedger()
    const imp = anImport()
    ok(applyLocal(ledger, [imp], NOW))
    expect(getDocument(ledger.db, 'import', imp.id)?.doc).toEqual(imp)
  })

  test("an import's tombstone sets deletedAt and keeps all else", () => {
    const ledger = tempLedger()
    const imp = anImport()
    ok(applyLocal(ledger, [imp], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.import.tombstone(imp, NOW)], NOW))
    expect(getDocument(ledger.db, 'import', imp.id)?.doc).toEqual({ ...imp, deletedAt: NOW })
  })

  test('a row naming its import needs no import document', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spend = aSpend(cash.id, food.id, '1.00', { origin: importedFrom(anImport()) })
    ok(applyLocal(ledger, [cash, food, spend], NOW))
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc.origin).toEqual(spend.origin)
  })

  test("a transaction's checkBatch passes", () => {
    const ledger = tempLedger()
    const spend = aSpend(anAccount().id, anAccount().id)
    expect(
      STORED_TYPES.transaction.checkBatch(ledger.db, [{ at: 0, doc: spend, previous: null }]),
    ).toBeNull()
  })

  test('a bank format is stored with its JSON columns intact', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    const format = aBankFormat(cash.id, { header: ['Date', 'Amount', 'Description', ''] })
    putDocument(ledger.db, { doc: format, version: VERSION })
    expect(getDocument(ledger.db, 'bankFormat', format.id)).toEqual({
      doc: format,
      version: VERSION,
    })
  })

  test("a bank format's checkEach refuses an account missing or deleted", () => {
    const ledger = tempLedger()
    const gone = anAccount({ deletedAt: NOW })
    ok(applyLocal(ledger, [gone], NOW))
    const unknown = anAccount().id
    const orphan = aBankFormat(unknown)
    expect(applyLocal(ledger, [orphan], NOW)).toEqual({
      ok: false,
      failure: {
        at: 0,
        code: 'ACCOUNT_NOT_FOUND',
        details: { accountId: unknown },
      },
    })
    expect(getDocument(ledger.db, 'bankFormat', orphan.id)).toBeNull()
    expect(applyLocal(ledger, [aBankFormat(gone.id)], NOW)).toEqual({
      ok: false,
      failure: {
        at: 0,
        code: 'ACCOUNT_DELETED',
        details: { accountId: gone.id },
      },
    })
  })

  test('an account and its format apply in one batch, whichever comes first', () => {
    const ledger = tempLedger()
    const card = anAccount({ path: 'liabilities:card', kind: 'card' })
    const format = aBankFormat(card.id)
    ok(applyLocal(ledger, [format, card], NOW))
    expect(getDocument(ledger.db, 'bankFormat', format.id)?.doc).toEqual(format)
  })

  test('a format tombstone is stored even after its account is gone', () => {
    const ledger = tempLedger()
    const card = anAccount({ path: 'liabilities:card', kind: 'card' })
    const format = aBankFormat(card.id)
    ok(applyLocal(ledger, [card, format], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.account.tombstone(card, NOW)], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.bankFormat.tombstone(format, NOW)], NOW))
    expect(getDocument(ledger.db, 'bankFormat', format.id)?.doc.deletedAt).toBe(NOW)
  })

  test('a live format never holds its account in use', () => {
    const ledger = tempLedger()
    const card = anAccount({ path: 'liabilities:card', kind: 'card' })
    const format = aBankFormat(card.id)
    ok(applyLocal(ledger, [card, format], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.account.tombstone(card, NOW)], NOW))
    expect(getDocument(ledger.db, 'account', card.id)?.doc.deletedAt).toBe(NOW)
  })

  test('a format mapped again replaces the one document', () => {
    const ledger = tempLedger()
    const card = anAccount({ path: 'liabilities:card', kind: 'card' })
    const format = aBankFormat(card.id)
    ok(applyLocal(ledger, [card, format], NOW))
    const mapped = {
      ...format,
      header: ['Date', 'Debit', 'Description'],
      amount: { kind: 'signed' as const, column: 'Debit' },
    }
    ok(applyLocal(ledger, [mapped], NOW))
    expect(getDocument(ledger.db, 'bankFormat', format.id)?.doc).toEqual(mapped)
  })

  test('a format from another device is stored without its account', () => {
    const ledger = tempLedger()
    const format = aBankFormat(anAccount().id)
    const version = { wallMs: NOW, counter: 0, deviceId: 'f0e1d2c3b4a59687' }
    const applied = applyReceived(ledger, [{ doc: format, version }], NOW)
    expect(applied.written).toEqual([{ type: 'bankFormat', id: format.id, version }])
    expect(applied.refused).toEqual([])
    expect(getDocument(ledger.db, 'bankFormat', format.id)?.doc).toEqual(format)
  })
})

describe('currenciesPostedTo', () => {
  test('the distinct currencies posted to an account, sorted', () => {
    const ledger = tempLedger()
    const card = anAccount({ path: 'liabilities:card', kind: 'card' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const other = anAccount({ path: 'expenses:eating out', kind: 'category' })
    const conversion = aSpend(card.id, food.id, '1500')
    conversion.postings = [
      { accountId: card.id, amount: '-1500', currency: 'JPY' },
      { accountId: food.id, amount: '1500', currency: 'JPY' },
      { accountId: card.id, amount: '-5.00', currency: 'CAD' },
      { accountId: food.id, amount: '5.00', currency: 'CAD' },
    ]
    for (const doc of [card, food, other, conversion])
      putDocument(ledger.db, { doc, version: VERSION })

    expect(currenciesPostedTo(ledger.db, card.id)).toEqual(['CAD', 'JPY'])
    expect(currenciesPostedTo(ledger.db, other.id)).toEqual([])
  })
})

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

/** The two files that may ask a document's type what to do. */
const TABLES = ['core/src/documents.ts', 'desktop/main/ledger/document-types.ts']

/** The SQL db:bundle writes from drizzle/: a migration may pick rows by their type. */
const GENERATED = 'desktop/main/db/migrations.ts'

const DISPATCH =
  /(?:===|!==|\s=)\s*'(?:account|transaction|rate)'|\bcase\s+'(?:account|transaction|rate)'\s*:/

/** Each line of `text` that chooses what to do by a document's type, as `file:line: code`. */
function dispatchIn(file: string, text: string): string[] {
  return text
    .split('\n')
    .flatMap((line, i) => (DISPATCH.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []))
}

const SOURCES = ['core/src', 'desktop/main']
  .flatMap((dir) =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f)),
  )
  .filter(
    (f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !TABLES.includes(f) && f !== GENERATED,
  )

describe('the guard on dispatch by type', () => {
  test('finds none outside the two tables', () => {
    expect(existsSync(join(ROOT, GENERATED))).toBe(true)
    expect(SOURCES).toEqual(expect.arrayContaining(['desktop/main/ledger/apply.ts']))
    const found = SOURCES.flatMap((f) => dispatchIn(f, readFileSync(join(ROOT, f), 'utf8')))
    expect(found).toEqual([])
  })

  test('names the file and line of a dispatch in another file', () => {
    const text = ['const a = 1', "if (doc.type === 'account') {", '}'].join('\n')
    expect(dispatchIn('desktop/main/elsewhere.ts', text)).toEqual([
      "desktop/main/elsewhere.ts:2: if (doc.type === 'account') {",
    ])
  })

  test('names a dispatch on a rate too', () => {
    expect(dispatchIn('x.ts', "if (doc.type === 'rate')")).toEqual([
      "x.ts:1: if (doc.type === 'rate')",
    ])
  })

  test("ignores 'account' in a command's To", () => {
    expect(dispatchIn('core/src/shapes.ts', "return 'account' in to ? to.account : null")).toEqual(
      [],
    )
  })
})
