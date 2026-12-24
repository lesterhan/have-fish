import { MAX_DRIFT_MS } from '@have-fish/core/clock'
import {
  type AccountDoc,
  DOCUMENT_TYPES,
  type DocumentOf,
  type DocumentTypeName,
  type LedgerDocument,
  type TransactionDoc,
} from '@have-fish/core/documents'
import { compareVersions } from '@have-fish/core/version'
import { describe, expect, expectTypeOf, onTestFinished, test } from 'vitest'
import { loadClock, saveClock } from '../db/clock'
import type { Ledger } from '../db/ledger'
import { applyLocal, byRank } from './apply'
import { anAccount, aSpend, MAKER, MANUAL, NOW, ok, tempLedger, tombstoneOf } from './fixtures'
import { anImport, importedFrom } from './imports.fixtures'
import { getDocument, putDocument } from './store'

const IMPORT_ID = '00000000-0000-4000-8000-0000000000b1'

const count = (ledger: Ledger, table: string) =>
  ledger.db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()

/** A ledger holding a cash account and a food category, applied locally. */
function withAccounts(): { ledger: Ledger; cash: AccountDoc; food: AccountDoc } {
  const ledger = tempLedger()
  const cash = anAccount()
  const food = anAccount({ path: 'expenses:food', kind: 'category' })
  ok(applyLocal(ledger, [cash, food], NOW))
  return { ledger, cash, food }
}

describe('applyLocal, one document', () => {
  test("a new spend is written, with a version carrying the file's device id", () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id)

    const applied = ok(applyLocal(ledger, [spend], NOW))

    const stored = getDocument(ledger.db, 'transaction', spend.id)
    expect(stored?.doc).toEqual(spend)
    expect(stored?.version.deviceId).toBe(ledger.meta.deviceId)
    expect(applied).toEqual({
      written: [{ type: 'transaction', id: spend.id, version: stored?.version }],
      same: 0,
      stale: 0,
      refused: [],
      clockAhead: false,
    })
  })

  test('the clock is saved at the last version written', () => {
    const { ledger, cash, food } = withAccounts()
    const applied = ok(applyLocal(ledger, [aSpend(cash.id, food.id)], NOW))
    const [written] = applied.written
    expect(loadClock(ledger.db)).toEqual({
      wallMs: written?.version.wallMs,
      counter: written?.version.counter,
    })
  })

  test('an edit writes a newer version, and the stored postings are the edit’s', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.50')
    const first = ok(applyLocal(ledger, [spend], NOW)).written[0]
    const edit: TransactionDoc = { ...aSpend(cash.id, food.id, '30.00'), id: spend.id }

    const second = ok(applyLocal(ledger, [edit], NOW)).written[0]

    expect(second?.version).toEqual({
      ...first?.version,
      counter: (first?.version.counter ?? 0) + 1,
    })
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc).toEqual(edit)
    expect(count(ledger, 'postings')).toBe(2)
  })

  test('a delete stores a tombstone with no postings, and an undelete brings it back', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id)
    ok(applyLocal(ledger, [spend], NOW))

    ok(applyLocal(ledger, [tombstoneOf(spend)], NOW + 1000))
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc).toEqual(tombstoneOf(spend))
    expect(count(ledger, 'postings')).toBe(0)

    ok(applyLocal(ledger, [spend], NOW + 2000))
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc).toEqual(spend)
    expect(count(ledger, 'postings')).toBe(2)
  })

  test('amounts are stored in their canonical form', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.5')
    ok(applyLocal(ledger, [spend], NOW))
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc.postings[1]?.amount).toBe('12.50')
  })

  test('a malformed document is refused with its place in the batch, and nothing moves', () => {
    const { ledger, cash, food } = withAccounts()
    const clock = loadClock(ledger.db)
    const unbalanced = aSpend(cash.id, food.id)
    unbalanced.postings[1] = { accountId: food.id, amount: '12.49', currency: 'CAD' }

    const outcome = applyLocal(ledger, [aSpend(cash.id, food.id), unbalanced], NOW)

    expect(outcome).toEqual({
      ok: false,
      failure: { at: 1, code: 'POSTINGS_DO_NOT_BALANCE', details: { currency: 'CAD', cents: -1 } },
    })
    expect(count(ledger, 'transactions')).toBe(0)
    expect(loadClock(ledger.db)).toEqual(clock)
  })

  test('a stored version the clock never saw throws, rather than dropping the edit', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id)
    const future = { wallMs: NOW + 3_600_000, counter: 0, deviceId: '0123456789abcdef' }
    putDocument(ledger.db, { doc: spend, version: future })

    expect(() => applyLocal(ledger, [{ ...spend, description: 'Edited' }], NOW)).toThrow(
      'A local version lost',
    )
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc).toEqual(spend)
  })
})

describe('applyLocal, the origin', () => {
  const DAY = 86_400_000
  const IMPORTED = {
    source: 'import',
    createdAt: NOW - DAY,
    deviceId: MAKER,
    file: 'td-oct.csv',
    line: 15,
    text: 'Alp**Mannerswudaokou',
    importId: IMPORT_ID,
  } as const

  test('an edit keeps the origin, its time and device too, not the edit’s', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.50', { origin: IMPORTED })
    ok(applyLocal(ledger, [spend], NOW - DAY))

    ok(applyLocal(ledger, [{ ...spend, date: '2026-10-30' }], NOW))

    const stored = getDocument(ledger.db, 'transaction', spend.id)
    expect(stored?.doc.origin).toEqual(IMPORTED)
    expect(stored?.version.wallMs).toBe(NOW)
    expect(stored?.version.deviceId).toBe(ledger.meta.deviceId)
  })

  test('rewording an imported spend keeps the description as the bank wrote it', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.50', {
      description: IMPORTED.text,
      origin: IMPORTED,
    })
    ok(applyLocal(ledger, [spend], NOW))

    ok(applyLocal(ledger, [{ ...spend, description: 'Lunch at Wudaokou' }], NOW))

    const stored = getDocument(ledger.db, 'transaction', spend.id)?.doc
    expect(stored?.description).toBe('Lunch at Wudaokou')
    expect(stored?.origin).toEqual(IMPORTED)
  })

  test('an edit that changes the origin is refused with its place in the batch, and nothing moves', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.50', { origin: IMPORTED })
    ok(applyLocal(ledger, [spend], NOW))
    const clock = loadClock(ledger.db)
    const other = aSpend(cash.id, food.id)
    const reimported = { ...spend, origin: { ...IMPORTED, file: 'td-nov.csv', line: 3 } }

    expect(applyLocal(ledger, [other, reimported], NOW)).toEqual({
      ok: false,
      failure: { at: 1, code: 'ORIGIN_CHANGED', details: { id: spend.id } },
    })
    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc).toEqual(spend)
    expect(getDocument(ledger.db, 'transaction', other.id)).toBeNull()
    expect(loadClock(ledger.db)).toEqual(clock)
  })

  test.each([
    ['its source', { source: 'manual', createdAt: NOW - DAY, deviceId: MAKER }],
    ['its time', { ...IMPORTED, createdAt: NOW }],
    ['its device', { ...IMPORTED, deviceId: '0123456789abcdef' }],
    ['its text', { ...IMPORTED, text: 'Lunch' }],
  ] as const)('changing %s alone is refused', (_title, origin) => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.50', { origin: IMPORTED })
    ok(applyLocal(ledger, [spend], NOW))

    const outcome = applyLocal(ledger, [{ ...spend, origin }], NOW)

    expect(outcome.ok || outcome.failure.code).toBe('ORIGIN_CHANGED')
  })

  test('an account whose origin changes is refused too', () => {
    const { ledger, cash } = withAccounts()
    const outcome = applyLocal(
      ledger,
      [{ ...cash, origin: { source: 'system', createdAt: NOW, deviceId: MAKER } }],
      NOW,
    )
    expect(outcome).toEqual({
      ok: false,
      failure: { at: 0, code: 'ORIGIN_CHANGED', details: { id: cash.id } },
    })
  })

  test('a delete keeps the origin', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id, '12.50', { origin: IMPORTED })
    ok(applyLocal(ledger, [spend], NOW))

    ok(applyLocal(ledger, [tombstoneOf(spend)], NOW))

    expect(getDocument(ledger.db, 'transaction', spend.id)?.doc.origin).toEqual(IMPORTED)
  })
})

describe('applyLocal, a batch', () => {
  test('an account and a spend that uses it apply together, in either order', () => {
    for (const order of ['account first', 'spend first']) {
      const ledger = tempLedger()
      const cash = anAccount()
      const food = anAccount({ path: 'expenses:food', kind: 'category' })
      const spend = aSpend(cash.id, food.id)
      const batch = order === 'account first' ? [cash, food, spend] : [spend, cash, food]

      const applied = ok(applyLocal(ledger, batch, NOW))

      expect(applied.written.map((w) => w.type)).toEqual(['account', 'account', 'transaction'])
      expect(getDocument(ledger.db, 'transaction', spend.id)?.doc).toEqual(spend)
    }
  })

  test('1,000 documents with time frozen get strictly increasing versions', () => {
    const { ledger, cash, food } = withAccounts()
    const spends = Array.from({ length: 1000 }, () => aSpend(cash.id, food.id))

    const { written } = ok(applyLocal(ledger, spends, NOW))

    expect(written).toHaveLength(1000)
    for (let i = 1; i < written.length; i++) {
      const [before, after] = [written[i - 1]?.version, written[i]?.version]
      expect(before && after && compareVersions(before, after)).toBe(-1)
    }
    expect(count(ledger, 'transactions')).toBe(1000)
  })
})

describe("applyLocal, a posting's account", () => {
  const MISSING = '00000000-0000-4000-8000-00000000dead'

  test('an account the file lacks is refused as ACCOUNT_NOT_FOUND', () => {
    const { ledger, cash } = withAccounts()
    expect(applyLocal(ledger, [aSpend(cash.id, MISSING)], NOW)).toEqual({
      ok: false,
      failure: { at: 0, code: 'ACCOUNT_NOT_FOUND', details: { accountId: MISSING } },
    })
  })

  test('a deleted account is refused as ACCOUNT_DELETED', () => {
    const { ledger, cash, food } = withAccounts()
    ok(applyLocal(ledger, [{ ...food, deletedAt: NOW }], NOW))
    expect(applyLocal(ledger, [aSpend(cash.id, food.id)], NOW)).toEqual({
      ok: false,
      failure: { at: 0, code: 'ACCOUNT_DELETED', details: { accountId: food.id } },
    })
  })

  test('deleting an account live transactions use is refused as ACCOUNT_IN_USE, with how many', () => {
    const { ledger, cash, food } = withAccounts()
    ok(applyLocal(ledger, [aSpend(cash.id, food.id), aSpend(cash.id, food.id)], NOW))
    expect(applyLocal(ledger, [{ ...food, deletedAt: NOW }], NOW)).toEqual({
      ok: false,
      failure: { at: 0, code: 'ACCOUNT_IN_USE', details: { accountId: food.id, transactions: 2 } },
    })
    expect(getDocument(ledger.db, 'account', food.id)?.doc.deletedAt).toBeNull()
  })

  test('checking a refusal’s code narrows its details', () => {
    const { ledger, cash, food } = withAccounts()
    ok(applyLocal(ledger, [aSpend(cash.id, food.id)], NOW))
    const outcome = applyLocal(ledger, [{ ...food, deletedAt: NOW }], NOW)
    if (outcome.ok) throw new Error('expected ACCOUNT_IN_USE')
    const f = outcome.failure
    if (f.code === 'ACCOUNT_IN_USE') expectTypeOf(f.details.transactions).toEqualTypeOf<number>()
    // @ts-expect-error without the check, details could be any code's
    f.details.transactions
  })

  test('an account whose only transaction is deleted can be deleted, in the same batch', () => {
    const { ledger, cash, food } = withAccounts()
    const spend = aSpend(cash.id, food.id)
    ok(applyLocal(ledger, [spend], NOW))
    ok(applyLocal(ledger, [{ ...food, deletedAt: NOW }, tombstoneOf(spend)], NOW))
    expect(getDocument(ledger.db, 'account', food.id)?.doc.deletedAt).toBe(NOW)
  })

  test('`at` is the place in the batch as passed, though accounts are applied first', () => {
    const ledger = tempLedger()
    const cash = anAccount()
    expect(applyLocal(ledger, [aSpend(cash.id, MISSING), cash], NOW)).toMatchObject({
      ok: false,
      failure: { at: 0, code: 'ACCOUNT_NOT_FOUND' },
    })
  })

  test('a batch of three with a bad third writes nothing, and the clock does not move', () => {
    const { ledger, cash, food } = withAccounts()
    const clock = loadClock(ledger.db)
    const batch = [aSpend(cash.id, food.id), aSpend(cash.id, food.id), aSpend(cash.id, MISSING)]

    expect(applyLocal(ledger, batch, NOW)).toMatchObject({
      ok: false,
      failure: { at: 2, code: 'ACCOUNT_NOT_FOUND' },
    })
    expect(count(ledger, 'transactions')).toBe(0)
    expect(count(ledger, 'postings')).toBe(0)
    expect(loadClock(ledger.db)).toEqual(clock)
  })
})

describe('applyLocal, a locked account', () => {
  /** The same spend, in yen. */
  const inYen = (spend: TransactionDoc): TransactionDoc => ({
    ...spend,
    postings: spend.postings.map((p) => ({ ...p, currency: 'JPY' })),
  })

  /** A ledger holding a card locked to CAD and a food category open to any currency. */
  function withCadCard() {
    const ledger = tempLedger()
    const card = anAccount({ path: 'liabilities:visa', kind: 'card', currency: 'CAD' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    ok(applyLocal(ledger, [card, food], NOW))
    return { ledger, card, food }
  }

  test('a posting in its currency is written', () => {
    const { ledger, card, food } = withCadCard()
    ok(applyLocal(ledger, [aSpend(card.id, food.id)], NOW))
    expect(count(ledger, 'transactions')).toBe(1)
  })

  test('a posting in another currency is refused with its place in the batch, and nothing moves', () => {
    const { ledger, card, food } = withCadCard()
    const clock = loadClock(ledger.db)

    const outcome = applyLocal(
      ledger,
      [aSpend(card.id, food.id), inYen(aSpend(card.id, food.id, '1500'))],
      NOW,
    )

    expect(outcome).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'ACCOUNT_CURRENCY_LOCKED',
        details: { accountId: card.id, currency: 'JPY', locked: 'CAD' },
      },
    })
    expect(count(ledger, 'transactions')).toBe(0)
    expect(loadClock(ledger.db)).toEqual(clock)
  })

  test('an account open to any currency takes yen', () => {
    const { ledger, food } = withCadCard()
    const cash = anAccount()
    ok(applyLocal(ledger, [cash, inYen(aSpend(cash.id, food.id, '1500'))], NOW))
    expect(count(ledger, 'transactions')).toBe(1)
  })

  test('a lock in the same batch applies to its spends: accounts go first', () => {
    const ledger = tempLedger()
    const cash = anAccount({ currency: 'CAD' })
    const food = anAccount({ path: 'expenses:food', kind: 'category' })

    const outcome = applyLocal(ledger, [inYen(aSpend(cash.id, food.id, '1500')), cash, food], NOW)

    expect(outcome.ok || outcome.failure).toMatchObject({ at: 0, code: 'ACCOUNT_CURRENCY_LOCKED' })
  })

  test('a yen dinner on a CAD card is written: the conversion account takes both sides', () => {
    const { ledger, card, food } = withCadCard()
    const conversion = anAccount({ path: 'equity:conversion', kind: 'conversion' })
    const dinner = aSpend(card.id, food.id, '13.70', {
      description: 'Dinner in Tokyo',
      postings: [
        { accountId: card.id, amount: '-13.70', currency: 'CAD' },
        { accountId: conversion.id, amount: '13.70', currency: 'CAD' },
        { accountId: conversion.id, amount: '-1500.00', currency: 'JPY' },
        { accountId: food.id, amount: '1500.00', currency: 'JPY' },
      ],
    })

    ok(applyLocal(ledger, [conversion, dinner], NOW))

    expect(getDocument(ledger.db, 'transaction', dinner.id)?.doc).toEqual(dinner)
  })

  /** A ledger whose open food category holds a yen spend from cash. */
  function withYenOnFood() {
    const ledger = tempLedger()
    const cash = anAccount()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const yen = inYen(aSpend(cash.id, food.id, '1500'))
    ok(applyLocal(ledger, [cash, food, yen], NOW))
    return { ledger, cash, food, yen }
  }

  test('locking an account that holds another currency is refused, and nothing moves', () => {
    const { ledger, food } = withYenOnFood()
    const clock = loadClock(ledger.db)

    const outcome = applyLocal(ledger, [anAccount(), { ...food, currency: 'CAD' }], NOW)

    expect(outcome).toEqual({
      ok: false,
      failure: {
        at: 1,
        code: 'ACCOUNT_HOLDS_OTHER_CURRENCIES',
        details: { accountId: food.id, currencies: ['JPY'] },
      },
    })
    expect(getDocument(ledger.db, 'account', food.id)?.doc.currency).toBeNull()
    expect(loadClock(ledger.db)).toEqual(clock)
  })

  test('locking it to the currency it holds is written', () => {
    const { ledger, food } = withYenOnFood()
    ok(applyLocal(ledger, [{ ...food, currency: 'JPY' }], NOW))
    expect(getDocument(ledger.db, 'account', food.id)?.doc.currency).toBe('JPY')
  })

  test('a lock in the batch that moves the other currency off the account is written', () => {
    const { ledger, cash, food, yen } = withYenOnFood()
    const inCad = { ...aSpend(cash.id, food.id, '13.70'), id: yen.id }
    ok(applyLocal(ledger, [{ ...food, currency: 'CAD' }, inCad], NOW))
    expect(getDocument(ledger.db, 'account', food.id)?.doc.currency).toBe('CAD')
  })

  test('a batch that locks and then unlocks the same account is written: its last word counts', () => {
    const { ledger, food } = withYenOnFood()
    ok(applyLocal(ledger, [{ ...food, currency: 'CAD' }, food], NOW))
    expect(getDocument(ledger.db, 'account', food.id)?.doc.currency).toBeNull()
  })

  test('a deleted spend holds nothing, so the lock is written', () => {
    const { ledger, food, yen } = withYenOnFood()
    ok(applyLocal(ledger, [tombstoneOf(yen)], NOW))
    ok(applyLocal(ledger, [{ ...food, currency: 'CAD' }], NOW))
    expect(getDocument(ledger.db, 'account', food.id)?.doc.currency).toBe('CAD')
  })

  test('unlocking is always written', () => {
    const { ledger, card } = withCadCard()
    ok(applyLocal(ledger, [{ ...card, currency: null }], NOW))
    expect(getDocument(ledger.db, 'account', card.id)?.doc.currency).toBeNull()
  })

  test('renaming a locked account that holds another currency keeps it: only a new lock is checked', () => {
    const { ledger, card, food } = withCadCard()
    // A yen posting can reach a locked card from another device, which is stored as it came.
    const yen = inYen(aSpend(card.id, food.id, '1500'))
    putDocument(ledger.db, {
      doc: yen,
      version: { wallMs: NOW - 1, counter: 0, deviceId: 'f0e1d2c3b4a59687' },
    })

    ok(applyLocal(ledger, [{ ...card, path: 'liabilities:visa:old' }], NOW))
    expect(getDocument(ledger.db, 'account', card.id)?.doc.path).toBe('liabilities:visa:old')
  })
})

describe('applyLocal, a clock stuck in the future', () => {
  test('more than the drift ahead, a spend is still written, and clockAhead is true', () => {
    const { ledger, cash, food } = withAccounts()
    saveClock(ledger.db, { wallMs: NOW + MAX_DRIFT_MS + 1, counter: 0 })
    const spend = aSpend(cash.id, food.id)

    const applied = ok(applyLocal(ledger, [spend], NOW))

    expect(applied.clockAhead).toBe(true)
    expect(getDocument(ledger.db, 'transaction', spend.id)?.version.wallMs).toBe(
      NOW + MAX_DRIFT_MS + 1,
    )
  })

  test('exactly the drift ahead, clockAhead is false', () => {
    const { ledger, cash, food } = withAccounts()
    saveClock(ledger.db, { wallMs: NOW + MAX_DRIFT_MS, counter: 0 })
    expect(ok(applyLocal(ledger, [aSpend(cash.id, food.id)], NOW)).clockAhead).toBe(false)
  })
})

/** Accounts, an import and a row it wrote, with a second import to write it again under. */
function importedRow() {
  const { ledger, cash, food } = withAccounts()
  const imp = anImport()
  const R = aSpend(cash.id, food.id, '12.50', { origin: importedFrom(imp) })
  ok(applyLocal(ledger, [imp, R], NOW))
  const imp2 = anImport()
  return { ledger, cash, food, imp, R, imp2 }
}

const tombstoneOfDoc = <T extends DocumentTypeName>(type: T, doc: DocumentOf<T>, at: number) =>
  DOCUMENT_TYPES[type].tombstone(doc, at)

/** Tombstones what a removal takes: the given documents, in one local batch at `at`. */
function takeOut(ledger: Ledger, docs: LedgerDocument[], at: number): void {
  ok(
    applyLocal(
      ledger,
      docs.map((doc) => tombstoneOfDoc(doc.type, doc, at)),
      at,
    ),
  )
}

describe('applyLocal, a row taken out with its import', () => {
  test('gives a row taken out with its import a later import as its origin', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)

    const write = { ...R, origin: importedFrom(imp2) }
    expect(applyLocal(ledger, [imp2, write], NOW + 2).ok).toBe(true)

    const stored = getDocument(ledger.db, 'transaction', R.id)?.doc
    expect(stored?.origin).toMatchObject({ source: 'import', importId: imp2.id })
    expect(stored?.deletedAt).toBeNull()
  })

  test('refuses another origin on a row taken out by hand, with its place in the batch', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R], NOW + 1)
    takeOut(ledger, [imp], NOW + 2)
    const before = getDocument(ledger.db, 'transaction', R.id)

    const write = { ...R, origin: importedFrom(imp2) }
    expect(applyLocal(ledger, [imp2, write], NOW + 3)).toEqual({
      ok: false,
      failure: { at: 1, code: 'ORIGIN_CHANGED', details: { id: R.id } },
    })
    expect(getDocument(ledger.db, 'transaction', R.id)).toEqual(before)
  })

  test('refuses another origin on a row taken out while its import is live', () => {
    const { ledger, R, imp2 } = importedRow()
    takeOut(ledger, [R], NOW + 1)

    const write = { ...R, origin: importedFrom(imp2) }
    expect(applyLocal(ledger, [imp2, write], NOW + 2)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses a manual origin on a row taken out with its import', () => {
    const { ledger, imp, R } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)

    expect(applyLocal(ledger, [{ ...R, deletedAt: null, origin: MANUAL }], NOW + 2)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('writes the old tombstone back over a row brought back under a later import', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    expect(applyLocal(ledger, [imp2, { ...R, origin: importedFrom(imp2) }], NOW + 2).ok).toBe(true)

    expect(
      applyLocal(
        ledger,
        [tombstoneOfDoc('import', imp2, NOW + 3), tombstoneOf(R, NOW + 1)],
        NOW + 3,
      ).ok,
    ).toBe(true)

    const stored = getDocument(ledger.db, 'transaction', R.id)?.doc
    expect(stored?.origin).toMatchObject({ source: 'import', importId: imp.id })
  })

  test('refuses a tombstone deleted at another moment over a row brought back', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    expect(applyLocal(ledger, [imp2, { ...R, origin: importedFrom(imp2) }], NOW + 2).ok).toBe(true)

    expect(
      applyLocal(
        ledger,
        [tombstoneOfDoc('import', imp2, NOW + 3), tombstoneOf(R, NOW + 3)],
        NOW + 3,
      ),
    ).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses another origin on an import document taken out', () => {
    const { ledger, imp, R } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)

    expect(
      applyLocal(ledger, [{ ...imp, origin: { ...MANUAL, createdAt: NOW + 2 } }], NOW + 2),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses a later origin from an import that was already there', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    ok(applyLocal(ledger, [imp2], NOW))
    takeOut(ledger, [R, imp], NOW + 1)

    expect(applyLocal(ledger, [{ ...R, origin: importedFrom(imp2) }], NOW + 2)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses a later origin from an import the batch rewrites live', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    ok(applyLocal(ledger, [imp2], NOW))
    takeOut(ledger, [R, imp], NOW + 1)

    expect(
      applyLocal(
        ledger,
        [
          { ...imp2, state: 'finished' },
          { ...R, origin: importedFrom(imp2) },
        ],
        NOW + 2,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses a row taken out with its import when the later write is a tombstone', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)

    expect(
      applyLocal(
        ledger,
        [imp2, tombstoneOf({ ...R, origin: importedFrom(imp2) }, NOW + 2)],
        NOW + 2,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses the old tombstone over a live row while its new import stays live', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    expect(applyLocal(ledger, [imp2, { ...R, origin: importedFrom(imp2) }], NOW + 2).ok).toBe(true)

    expect(applyLocal(ledger, [tombstoneOf(R, NOW + 1)], NOW + 3)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses the old tombstone over a row deleted by hand under its new import', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    const back = { ...R, origin: importedFrom(imp2) }
    ok(applyLocal(ledger, [imp2, back], NOW + 2))
    takeOut(ledger, [back], NOW + 3)

    expect(
      applyLocal(
        ledger,
        [tombstoneOfDoc('import', imp2, NOW + 4), tombstoneOf(R, NOW + 1)],
        NOW + 4,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses an old tombstone taken out after the row came back', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    expect(applyLocal(ledger, [imp2, { ...R, origin: importedFrom(imp2) }], NOW + 2).ok).toBe(true)
    const imp3 = anImport()
    ok(applyLocal(ledger, [imp3], NOW + 3))
    takeOut(ledger, [imp3], NOW + 3)

    expect(
      applyLocal(
        ledger,
        [
          tombstoneOfDoc('import', imp2, NOW + 4),
          tombstoneOf({ ...R, origin: importedFrom(imp3) }, NOW + 3),
        ],
        NOW + 4,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses an old tombstone taken out after the row came back, though edited since', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    const back = { ...R, origin: importedFrom(imp2) }
    takeOut(ledger, [R, imp], NOW + 1)
    ok(applyLocal(ledger, [imp2, back], NOW + 2))
    const imp3 = anImport()
    ok(applyLocal(ledger, [imp3], NOW + 3))
    takeOut(ledger, [imp3], NOW + 3)
    ok(applyLocal(ledger, [{ ...back, description: 'Lunch' }], NOW + 4))

    expect(
      applyLocal(
        ledger,
        [
          tombstoneOfDoc('import', imp2, NOW + 5),
          tombstoneOf({ ...R, origin: importedFrom(imp3) }, NOW + 3),
        ],
        NOW + 5,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses the old tombstone when the new import was already taken out', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    ok(applyLocal(ledger, [imp2, { ...R, origin: importedFrom(imp2) }], NOW + 2))
    takeOut(ledger, [imp2], NOW + 3)

    expect(
      applyLocal(
        ledger,
        [tombstoneOfDoc('import', imp2, NOW + 4), tombstoneOf(R, NOW + 1)],
        NOW + 4,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses the old tombstone when the batch writes the new import live', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)
    ok(applyLocal(ledger, [imp2, { ...R, origin: importedFrom(imp2) }], NOW + 2))

    expect(applyLocal(ledger, [imp2, tombstoneOf(R, NOW + 1)], NOW + 3)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses another line on a row brought back under its own import', () => {
    const { ledger, imp, R } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)

    const write = { ...R, origin: { ...importedFrom(imp), line: 9 } }
    expect(applyLocal(ledger, [imp, write], NOW + 2)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses a later origin from a removed import the batch leaves out', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    ok(applyLocal(ledger, [imp2], NOW))
    takeOut(ledger, [R, imp, imp2], NOW + 1)

    expect(applyLocal(ledger, [{ ...R, origin: importedFrom(imp2) }], NOW + 2)).toMatchObject({
      ok: false,
      failure: { code: 'ORIGIN_CHANGED' },
    })
  })

  test('refuses a later origin from an import the batch takes out', () => {
    const { ledger, imp, R, imp2 } = importedRow()
    takeOut(ledger, [R, imp], NOW + 1)

    expect(
      applyLocal(
        ledger,
        [tombstoneOfDoc('import', imp2, NOW + 2), { ...R, origin: importedFrom(imp2) }],
        NOW + 2,
      ),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
  })

  test('refuses an import origin on a spend I typed that is live', () => {
    const { ledger, cash, food, imp, R } = importedRow()
    const S = aSpend(cash.id, food.id, '3.00')
    ok(applyLocal(ledger, [S], NOW))
    takeOut(ledger, [R, imp], NOW + 1)

    expect(
      applyLocal(ledger, [tombstoneOf({ ...S, origin: importedFrom(imp) }, NOW + 1)], NOW + 2),
    ).toMatchObject({ ok: false, failure: { code: 'ORIGIN_CHANGED' } })
    expect(getDocument(ledger.db, 'transaction', S.id)?.doc).toEqual(S)
  })

  test('refuses an import origin on a spend I typed that was deleted', () => {
    const { ledger, cash, food, imp2 } = importedRow()
    const S = aSpend(cash.id, food.id, '3.00')
    ok(applyLocal(ledger, [S], NOW))
    takeOut(ledger, [S], NOW + 1)

    expect(applyLocal(ledger, [imp2, { ...S, origin: importedFrom(imp2) }], NOW + 2)).toMatchObject(
      {
        ok: false,
        failure: { code: 'ORIGIN_CHANGED' },
      },
    )
  })
})

describe('byRank', () => {
  test('puts accounts before transactions, and keeps the order within a type', () => {
    const [a1, a2] = [anAccount(), anAccount()]
    const [t1, t2] = [aSpend(a1.id, a2.id), aSpend(a2.id, a1.id)]
    const items = [t1, a1, t2, a2].map((doc) => ({ doc }))
    expect(byRank(items).map((i) => i.doc)).toEqual([a1, a2, t1, t2])
  })

  test('of nothing is nothing', () => {
    expect(byRank([])).toEqual([])
  })

  test("follows the table's ranks, not the alphabet", () => {
    const { account, transaction } = DOCUMENT_TYPES
    const ranks = { account: account.rank, transaction: transaction.rank }
    onTestFinished(() => {
      account.rank = ranks.account
      transaction.rank = ranks.transaction
    })
    account.rank = ranks.transaction
    transaction.rank = ranks.account

    const a1 = anAccount()
    const t1 = aSpend(a1.id, a1.id)
    expect(byRank([t1, a1].map((doc) => ({ doc }))).map((i) => i.doc)).toEqual([t1, a1])
  })
})
