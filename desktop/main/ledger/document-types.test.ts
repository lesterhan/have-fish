import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DOCUMENT_TYPES, type RateDoc } from '@have-fish/core/documents'
import { describe, expect, test, vi } from 'vitest'
import { currenciesPostedTo } from './account-checks'
import { applyLocal, applyReceived } from './apply'
import { aBalanceCheck } from './balance-checks.fixtures'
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
    for (const doc of [
      cash,
      spend,
      aRate(),
      aSetting(),
      anImport(),
      aBankFormat(cash.id),
      aBalanceCheck(cash.id),
    ]) {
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

  test("a bank format's checkEach checks each currency's account and a locked Into's own", () => {
    const ledger = tempLedger()
    const into = anAccount({ currency: 'CAD' })
    const intoAny = anAccount()
    const other = anAccount({ currency: 'USD' })
    const same = anAccount({ currency: 'CAD' })
    const gone = anAccount({ currency: 'CAD', deletedAt: NOW })
    ok(applyLocal(ledger, [into, intoAny, other, same, gone], NOW))
    const { checkEach } = STORED_TYPES.bankFormat
    const missing = anAccount().id
    const formatOf = (accountId: string, entry: { currency: string; accountId: string }) =>
      aBankFormat(accountId, { byCurrency: [entry] })
    expect(
      checkEach(ledger.db, formatOf(into.id, { currency: 'EUR', accountId: missing })),
    ).toEqual({
      code: 'ACCOUNT_NOT_FOUND',
      details: { accountId: missing },
    })
    expect(
      checkEach(ledger.db, formatOf(into.id, { currency: 'EUR', accountId: gone.id })),
    ).toEqual({
      code: 'ACCOUNT_DELETED',
      details: { accountId: gone.id },
    })
    expect(
      checkEach(ledger.db, formatOf(into.id, { currency: 'EUR', accountId: other.id })),
    ).toEqual({
      code: 'ACCOUNT_CURRENCY_LOCKED',
      details: { accountId: other.id, currency: 'EUR', locked: 'USD' },
    })
    expect(
      checkEach(ledger.db, formatOf(into.id, { currency: 'CAD', accountId: same.id })),
    ).toEqual({
      code: 'BANK_FORMAT_ACCOUNT_REPEATED',
      details: { accountId: same.id },
    })
    const unlocked = formatOf(intoAny.id, { currency: 'CAD', accountId: same.id })
    expect(checkEach(ledger.db, unlocked)).toBeNull()
    ok(applyLocal(ledger, [unlocked], NOW))
    expect(getDocument(ledger.db, 'bankFormat', unlocked.id)?.doc).toEqual(unlocked)
    const tombstoned = DOCUMENT_TYPES.bankFormat.tombstone(
      formatOf(into.id, { currency: 'EUR', accountId: gone.id }),
      NOW,
    )
    ok(applyLocal(ledger, [tombstoned], NOW))
    expect(getDocument(ledger.db, 'bankFormat', tombstoned.id)?.doc).toEqual(tombstoned)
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

  test("a balance check's checkEach refuses an id that isn't derived, and passes a valid one", () => {
    const ledger = tempLedger()
    const cash = anAccount()
    ok(applyLocal(ledger, [cash], NOW))
    const { checkEach } = STORED_TYPES.balanceCheck
    const id = '00000000-0000-4000-8000-000000000001'
    expect(checkEach(ledger.db, aBalanceCheck(cash.id, { id }))).toEqual({
      code: 'BALANCE_CHECK_ID_MISMATCH',
      details: { id },
    })
    expect(checkEach(ledger.db, aBalanceCheck(cash.id))).toBeNull()
  })

  test("a balance check's checkEach refuses an account missing, deleted, or locked to another currency", () => {
    const ledger = tempLedger()
    const gone = anAccount({ deletedAt: NOW })
    const card = anAccount({ path: 'liabilities:card', kind: 'card', currency: 'CAD' })
    ok(applyLocal(ledger, [gone, card], NOW))
    const { checkEach } = STORED_TYPES.balanceCheck
    const missing = anAccount().id

    expect(checkEach(ledger.db, aBalanceCheck(missing))).toEqual({
      code: 'ACCOUNT_NOT_FOUND',
      details: { accountId: missing },
    })
    expect(checkEach(ledger.db, aBalanceCheck(gone.id))).toEqual({
      code: 'ACCOUNT_DELETED',
      details: { accountId: gone.id },
    })
    expect(checkEach(ledger.db, aBalanceCheck(card.id, { currency: 'USD' }))).toEqual({
      code: 'ACCOUNT_CURRENCY_LOCKED',
      details: { accountId: card.id, currency: 'USD', locked: 'CAD' },
    })
  })

  test('a tombstoned balance check passes checkEach on a removed account', () => {
    const ledger = tempLedger()
    const gone = anAccount({ deletedAt: NOW })
    ok(applyLocal(ledger, [gone], NOW))
    const tombstoned = DOCUMENT_TYPES.balanceCheck.tombstone(aBalanceCheck(gone.id), NOW)
    expect(STORED_TYPES.balanceCheck.checkEach(ledger.db, tombstoned)).toBeNull()
  })

  test('a tombstoned balance check with a wrong id is refused on a removed account', () => {
    const ledger = tempLedger()
    const gone = anAccount({ deletedAt: NOW })
    ok(applyLocal(ledger, [gone], NOW))
    const id = '00000000-0000-4000-8000-000000000001'
    const wrong = aBalanceCheck(gone.id, { id, deletedAt: NOW })
    expect(STORED_TYPES.balanceCheck.checkEach(ledger.db, wrong)).toEqual({
      code: 'BALANCE_CHECK_ID_MISMATCH',
      details: { id },
    })
  })

  test('the same check written again keeps its id and replaces the one row', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    ok(applyLocal(ledger, [cash], NOW))
    const check = aBalanceCheck(cash.id)
    ok(applyLocal(ledger, [check], NOW))
    const again = aBalanceCheck(cash.id, { amount: '1200.00' })
    expect(again.id).toBe(check.id)
    ok(applyLocal(ledger, [again], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(again)
    expect(ledger.db.prepare('SELECT count(*) FROM balanceChecks').pluck().get()).toBe(1)
  })

  test('a tombstoned check written again comes back live at its new amount', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    ok(applyLocal(ledger, [cash], NOW))
    const check = aBalanceCheck(cash.id)
    ok(applyLocal(ledger, [check], NOW))
    ok(applyLocal(ledger, [DOCUMENT_TYPES.balanceCheck.tombstone(check, NOW)], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc.deletedAt).toBe(NOW)
    const back = aBalanceCheck(cash.id, { amount: '99.00' })
    ok(applyLocal(ledger, [back], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(back)
  })

  test('a new check on a parent with no postings of its own is refused, and nothing is written', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    const child = anAccount({ path: 'assets:wise:cad' })
    ok(applyLocal(ledger, [wise, child], NOW))
    const check = aBalanceCheck(wise.id)
    expect(applyLocal(ledger, [check], NOW)).toEqual({
      ok: false,
      failure: {
        at: 0,
        code: 'BALANCE_CHECK_PARENT_EMPTY',
        details: { accountId: wise.id },
      },
    })
    expect(getDocument(ledger.db, 'balanceCheck', check.id)).toBeNull()
  })

  test('a parent with a spend of its own in another currency takes a CAD check', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    const child = anAccount({ path: 'assets:wise:cad' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spend = aSpend(wise.id, food.id)
    spend.postings = spend.postings.map((p) => ({ ...p, currency: 'EUR' }))
    ok(applyLocal(ledger, [wise, child, food, spend], NOW))
    const check = aBalanceCheck(wise.id)
    ok(applyLocal(ledger, [check], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(check)
  })

  test('an empty leaf takes a check', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    const child = anAccount({ path: 'assets:wise:cad' })
    ok(applyLocal(ledger, [wise, child], NOW))
    const check = aBalanceCheck(child.id)
    ok(applyLocal(ledger, [check], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(check)
  })

  test('an account whose name only starts like the parent is not under it', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    const wisdom = anAccount({ path: 'assets:wisdom' })
    ok(applyLocal(ledger, [wise, wisdom], NOW))
    const check = aBalanceCheck(wise.id)
    ok(applyLocal(ledger, [check], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(check)
  })

  test('a child is found under a parent whose path has capitals', () => {
    const ledger = tempLedger()
    const parent = anAccount({ path: 'assets:Wise' })
    const child = anAccount({ path: 'assets:Wise:CAD' })
    ok(applyLocal(ledger, [parent, child], NOW))
    const check = aBalanceCheck(parent.id)
    expect(applyLocal(ledger, [check], NOW)).toEqual({
      ok: false,
      failure: {
        at: 0,
        code: 'BALANCE_CHECK_PARENT_EMPTY',
        details: { accountId: parent.id },
      },
    })
    expect(getDocument(ledger.db, 'balanceCheck', check.id)).toBeNull()
  })

  test("an account that sorts after the parent's children is not under it", () => {
    const ledger = tempLedger()
    const ab = anAccount({ path: 'assets:a_b' })
    const axb = anAccount({ path: 'assets:axb:cad' })
    ok(applyLocal(ledger, [ab, axb], NOW))
    const check = aBalanceCheck(ab.id)
    ok(applyLocal(ledger, [check], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(check)
  })

  test('a removed child does not make its parent a parent with accounts under it', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    const child = anAccount({ path: 'assets:wise:cad' })
    ok(applyLocal(ledger, [wise, child], NOW))
    ok(applyLocal(ledger, [{ ...child, deletedAt: NOW }], NOW))
    const check = aBalanceCheck(wise.id)
    ok(applyLocal(ledger, [check], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(check)
  })

  test('a check on a leaf stays when a child is added, and is written again at another amount', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    ok(applyLocal(ledger, [wise], NOW))
    const check = aBalanceCheck(wise.id)
    ok(applyLocal(ledger, [check], NOW))
    const child = anAccount({ path: 'assets:wise:cad' })
    const applied = ok(applyLocal(ledger, [child, check], NOW))
    expect(applied.written.map((w) => w.type)).toEqual(['account', 'balanceCheck'])
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(check)
    const again = aBalanceCheck(wise.id, { amount: '77.00' })
    ok(applyLocal(ledger, [again], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(again)
  })

  test('a check written once on a parent whose postings are then removed stays writable', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    const child = anAccount({ path: 'assets:wise:cad' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const spend = aSpend(wise.id, food.id)
    ok(applyLocal(ledger, [wise, child, food, spend], NOW))
    const check = aBalanceCheck(wise.id)
    ok(applyLocal(ledger, [check], NOW))
    ok(applyLocal(ledger, [tombstoneOf(spend)], NOW))
    const again = aBalanceCheck(wise.id, { amount: '88.00' })
    ok(applyLocal(ledger, [again], NOW))
    expect(getDocument(ledger.db, 'balanceCheck', check.id)?.doc).toEqual(again)
  })

  test('a batch that adds a child and a check on its parent is refused after the whole batch', () => {
    const ledger = tempLedger()
    const wise = anAccount({ path: 'assets:wise' })
    ok(applyLocal(ledger, [wise], NOW))
    const child = anAccount({ path: 'assets:wise:cad' })
    const check = aBalanceCheck(wise.id)
    expect(applyLocal(ledger, [child, check], NOW)).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'BALANCE_CHECK_PARENT_EMPTY',
        details: { accountId: wise.id },
      },
    })
    expect(getDocument(ledger.db, 'account', child.id)).toBeNull()
    expect(getDocument(ledger.db, 'balanceCheck', check.id)).toBeNull()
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
