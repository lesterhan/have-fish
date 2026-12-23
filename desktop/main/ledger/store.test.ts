import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type AccountDoc, readDocument, type TransactionDoc } from '@have-fish/core/documents'
import type { Versioned } from '@have-fish/core/versioned'
import Database from 'better-sqlite3'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { migrate } from '../db/migrate'
import { MIGRATIONS } from '../db/migrations'
import { transactions } from '../db/schema'
import { STORED_TYPES } from './document-types'
import { getDocument, heldIds, liveIds, putDocument } from './store'

const NOW = Date.UTC(2026, 9, 29, 12)
const SPEND_ID = '00000000-0000-4000-8000-000000000001'
const CARD = '00000000-0000-4000-8000-0000000000a1'
const GROCERIES = '00000000-0000-4000-8000-0000000000a2'
const RESTAURANTS = '00000000-0000-4000-8000-0000000000a3'
const V1 = { wallMs: NOW, counter: 0, deviceId: '0123456789abcdef' }
const V2 = { ...V1, counter: 1 }
const IMPORT_ID = '00000000-0000-4000-8000-0000000000b1'
const MANUAL = { source: 'manual', createdAt: NOW, deviceId: 'feedfacecafebeef' } as const

const SPEND: Versioned<TransactionDoc> = {
  doc: {
    type: 'transaction',
    id: SPEND_ID,
    date: '2026-10-29',
    description: 'Groceries',
    postings: [
      { accountId: CARD, amount: '-30.00', currency: 'CAD' },
      { accountId: GROCERIES, amount: '20.00', currency: 'CAD' },
      { accountId: RESTAURANTS, amount: '10.00', currency: 'CAD' },
    ],
    ruleId: null,
    deletedAt: null,
    origin: MANUAL,
  },
  version: V1,
}

const cash = (id: string): Versioned<AccountDoc> => ({
  doc: {
    type: 'account',
    id,
    path: 'assets:cash',
    kind: 'cash',
    currency: null,
    deletedAt: null,
    origin: MANUAL,
  },
  version: V1,
})

let db: Database.Database
beforeEach(() => {
  db = new Database(':memory:')
  migrate(db, MIGRATIONS, NOW, join(tmpdir(), 'havefish-never-written'))
})
afterEach(() => db.close())

const count = (table: string) => db.prepare(`SELECT count(*) FROM ${table}`).pluck().get()

describe('putDocument and getDocument', () => {
  test('a transaction comes back as it went in', () => {
    putDocument(db, SPEND)
    expect(getDocument(db, 'transaction', SPEND_ID)).toEqual(SPEND)
  })

  test('an account comes back as it went in', () => {
    putDocument(db, cash(CARD))
    expect(getDocument(db, 'account', CARD)).toEqual(cash(CARD))
  })

  const SYSTEM = { ...MANUAL, source: 'system' } as const
  const IMPORTED = {
    ...MANUAL,
    source: 'import',
    file: 'td-oct.csv',
    line: 15,
    text: 'Alp**Mannerswudaokou',
    importId: IMPORT_ID,
  } as const

  test.each([
    ['manual transaction', SPEND.doc, MANUAL],
    ['imported transaction', SPEND.doc, IMPORTED],
    ['system transaction', SPEND.doc, SYSTEM],
    ['manual account', cash(CARD).doc, MANUAL],
    ['system account', cash(CARD).doc, SYSTEM],
  ] as const)('a %s comes back as readDocument read it', (_title, doc, origin) => {
    const read = readDocument({ ...doc, origin })
    if (!read.ok) throw new Error(JSON.stringify(read.failure))
    putDocument(db, { doc: read.value, version: V1 })
    expect(getDocument(db, read.value.type, doc.id)).toEqual({ doc: read.value, version: V1 })
  })

  test('one import is its file and time: another import of a same-named file is not in it', () => {
    const DAY = 86_400_000
    const october = { ...IMPORTED, createdAt: NOW - 30 * DAY }
    const november = { ...IMPORTED, createdAt: NOW }
    const spend = (n: number, origin: TransactionDoc['origin']) => ({
      doc: { ...SPEND.doc, id: `00000000-0000-4000-8000-00000000000${n}`, origin },
      version: V1,
    })
    for (const v of [spend(1, october), spend(2, october), spend(3, november), spend(4, MANUAL)]) {
      putDocument(db, v)
    }

    const ids = drizzle(db)
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.originFile, 'td-oct.csv'),
          eq(transactions.originCreatedAt, october.createdAt),
        ),
      )
      .orderBy(transactions.id)
      .all()
      .map((r) => r.id)

    expect(ids).toEqual([spend(1, october).doc.id, spend(2, october).doc.id])
  })

  test.each([
    ['open to any currency', null],
    ['locked to CAD', 'CAD'],
  ])('an account %s comes back as readDocument read it', (_title, currency) => {
    const read = readDocument({ ...cash(CARD).doc, currency })
    if (!read.ok) throw new Error(JSON.stringify(read.failure))
    putDocument(db, { doc: read.value, version: V1 })
    expect(getDocument(db, 'account', CARD)).toEqual({ doc: read.value, version: V1 })
  })

  test('an unknown id, or one of the other type, is null', () => {
    putDocument(db, SPEND)
    putDocument(db, cash(CARD))
    expect(getDocument(db, 'transaction', GROCERIES)).toBeNull()
    expect(getDocument(db, 'account', SPEND_ID)).toBeNull()
    expect(getDocument(db, 'transaction', CARD)).toBeNull()
  })

  test('putting the same id with fewer postings leaves only the new ones', () => {
    putDocument(db, SPEND)
    const twoLegs: Versioned<TransactionDoc> = {
      doc: {
        ...SPEND.doc,
        postings: [
          { accountId: CARD, amount: '-30.00', currency: 'CAD' },
          { accountId: GROCERIES, amount: '30.00', currency: 'CAD' },
        ],
      },
      version: V2,
    }
    putDocument(db, twoLegs)

    expect(count('postings')).toBe(2)
    expect(getDocument(db, 'transaction', SPEND_ID)).toEqual(twoLegs)
  })

  test('a tombstone over a live transaction removes its postings, and keeps its row', () => {
    putDocument(db, SPEND)
    const tombstone: Versioned<TransactionDoc> = {
      doc: { ...SPEND.doc, postings: [], deletedAt: NOW },
      version: V2,
    }
    putDocument(db, tombstone)

    expect(count('postings')).toBe(0)
    expect(count('transactions')).toBe(1)
    expect(getDocument(db, 'transaction', SPEND_ID)).toEqual(tombstone)
  })

  const withGoneSpend = () => {
    const goneId = '00000000-0000-4000-8000-000000000002'
    const neverId = '00000000-0000-4000-8000-000000000003'
    putDocument(db, SPEND)
    putDocument(db, {
      doc: { ...SPEND.doc, id: goneId, postings: [], deletedAt: NOW },
      version: V1,
    })
    return { goneId, neverId }
  }

  test('heldIds finds live and tombstoned transactions, and not a stranger', () => {
    const { goneId, neverId } = withGoneSpend()

    expect(heldIds(db, [SPEND_ID, goneId, neverId])).toEqual(new Set([SPEND_ID, goneId]))
  })

  test('liveIds finds live transactions and leaves tombstones out', () => {
    const { goneId, neverId } = withGoneSpend()

    expect(liveIds(db, [SPEND_ID, goneId, neverId])).toEqual(new Set([SPEND_ID]))
  })

  test('a posting to an account the file lacks is stored', () => {
    expect(count('accounts')).toBe(0)
    putDocument(db, SPEND)
    expect(getDocument(db, 'transaction', SPEND_ID)).toEqual(SPEND)
  })

  test('two accounts with the same path are both stored', () => {
    putDocument(db, cash(CARD))
    putDocument(db, cash(GROCERIES))
    expect(count('accounts')).toBe(2)
  })

  test('putting an account again replaces it', () => {
    putDocument(db, cash(CARD))
    const deleted: Versioned<AccountDoc> = {
      doc: { ...cash(CARD).doc, deletedAt: NOW },
      version: V2,
    }
    putDocument(db, deleted)
    expect(count('accounts')).toBe(1)
    expect(getDocument(db, 'account', CARD)).toEqual(deleted)
  })
})

describe('a failed put', () => {
  // Makes the posting insert fail, after the root row is already written.
  const breakPostings = () =>
    db.exec(`CREATE TRIGGER fail BEFORE INSERT ON postings BEGIN SELECT RAISE(ABORT, 'boom'); END`)

  test('leaves no transaction behind', () => {
    breakPostings()
    expect(() => putDocument(db, SPEND)).toThrow('boom')
    expect(count('transactions')).toBe(0)
  })

  test('leaves the previous version whole', () => {
    putDocument(db, SPEND)
    breakPostings()
    const edit: Versioned<TransactionDoc> = {
      doc: { ...SPEND.doc, description: 'Edited' },
      version: V2,
    }
    expect(() => putDocument(db, edit)).toThrow('boom')
    expect(getDocument(db, 'transaction', SPEND_ID)).toEqual(SPEND)
  })

  test("any type's put is whole: one that throws after writing leaves nothing", () => {
    const { put } = STORED_TYPES.account
    const half = vi.spyOn(STORED_TYPES.account, 'put').mockImplementation((d, v) => {
      put(d, v)
      throw new Error('boom')
    })
    onTestFinished(() => half.mockRestore())
    expect(() => putDocument(db, cash(CARD))).toThrow('boom')
    expect(count('accounts')).toBe(0)
  })

  test("inside a caller's transaction, rolls back with it", () => {
    const fail = db.transaction(() => {
      putDocument(db, SPEND)
      throw new Error('the caller changed its mind')
    })
    expect(fail).toThrow('changed its mind')
    expect(count('transactions')).toBe(0)
    expect(count('postings')).toBe(0)
  })
})
