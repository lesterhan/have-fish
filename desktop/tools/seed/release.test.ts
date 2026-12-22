// The release fixtures: the book every release keeps, written into a folder once.

import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ACCOUNT_KINDS } from '@have-fish/core/account-kind'
import { fitsCurrency } from '@have-fish/core/currencies'
import { DOCUMENT_TYPES } from '@have-fish/core/documents'
import { cents, format } from '@have-fish/core/money'
import type { Versioned } from '@have-fish/core/versioned'
import { describe, expect, onTestFinished, test } from 'vitest'
import { noonOf } from '../../scenes/fixture'
import { keepRelease, RELEASE_TODAY, releaseBook } from './release'

/** Runs keepRelease into a fresh temp folder and reads its two files back. */
function keptInto() {
  const root = mkdtempSync(join(tmpdir(), 'havefish-release-test-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  keepRelease('9.9.9', root)
  const folder = join(root, '9.9.9')
  const envelopes: Versioned[] = JSON.parse(readFileSync(join(folder, 'envelopes.json'), 'utf8'))
  return { root, folder, envelopes }
}

const docsOf = (envelopes: Versioned[]) => envelopes.map((envelope) => envelope.doc)
const transactionsOf = (envelopes: Versioned[]) =>
  docsOf(envelopes).flatMap((doc) => (doc.type === 'transaction' ? [doc] : []))

describe('keepRelease', () => {
  test('writes exactly ledger.sqlite and envelopes.json, with no wal or shm', () => {
    const { folder } = keptInto()

    expect(readdirSync(folder).sort()).toEqual(['envelopes.json', 'ledger.sqlite'])
  })

  test('a second call into the same folder throws already kept and leaves the bytes', () => {
    const { root, folder } = keptInto()
    const ledgerBefore = readFileSync(join(folder, 'ledger.sqlite'))
    const envelopesBefore = readFileSync(join(folder, 'envelopes.json'))

    expect(() => keepRelease('9.9.9', root)).toThrow('releases/9.9.9 is already kept')
    expect(readdirSync(folder).sort()).toEqual(['envelopes.json', 'ledger.sqlite'])
    expect(readFileSync(join(folder, 'ledger.sqlite')).equals(ledgerBefore)).toBe(true)
    expect(readFileSync(join(folder, 'envelopes.json')).equals(envelopesBefore)).toBe(true)
  })

  test('the kept envelopes hold every document type', () => {
    const types = new Set(docsOf(keptInto().envelopes).map((doc) => doc.type))

    expect(types).toEqual(new Set(Object.keys(DOCUMENT_TYPES)))
  })

  test('the kept accounts hold every account kind', () => {
    const kinds = new Set(
      docsOf(keptInto().envelopes).flatMap((doc) => (doc.type === 'account' ? [doc.kind] : [])),
    )

    expect(kinds).toEqual(new Set(ACCOUNT_KINDS))
  })

  test('the kept transactions hold manual, import and system origins', () => {
    const transactions = transactionsOf(keptInto().envelopes)

    expect(new Set(transactions.map((doc) => doc.origin.source))).toEqual(
      new Set(['manual', 'import', 'system']),
    )
    const imported = transactions.find((doc) => doc.origin.source === 'import')
    expect(imported).toBeDefined()
    if (imported?.origin.source !== 'import') throw new Error('no import origin kept')
    expect(imported.origin.file).toBe('statement.csv')
    expect(imported.origin.line).toBeGreaterThanOrEqual(2)
    expect(imported.origin.text).toBe('CAFÉ ÉPICERIE')
  })

  test('the kept docs hold a null and a set currency, and typed and fetched rates', () => {
    const docs = docsOf(keptInto().envelopes)
    const accounts = docs.flatMap((doc) => (doc.type === 'account' ? [doc] : []))
    const rates = docs.flatMap((doc) => (doc.type === 'rate' ? [doc] : []))

    expect(accounts.some((doc) => doc.currency === null)).toBe(true)
    expect(accounts.some((doc) => doc.currency !== null)).toBe(true)
    expect(rates.find((doc) => doc.origin.source === 'manual')).toMatchObject({
      published: null,
      origin: { source: 'manual' },
    })
    const fetched = rates.find((doc) => doc.origin.source === 'system')
    expect(fetched).toMatchObject({ origin: { source: 'system' } })
    expect(typeof fetched?.published).toBe('string')
  })

  test('the kept envelopes hold a deleted account and a deleted transaction', () => {
    const docs = docsOf(keptInto().envelopes)

    expect(docs.some((doc) => doc.type === 'account' && doc.deletedAt !== null)).toBe(true)
    const deleted = docs.find((doc) => doc.type === 'transaction' && doc.deletedAt !== null)
    expect(deleted).toBeDefined()
    expect(deleted).toMatchObject({ postings: [], deletedAt: expect.any(Number) })
  })

  test('the kept envelopes hold a deleted rate', () => {
    const deleted = docsOf(keptInto().envelopes).find(
      (doc) => doc.type === 'rate' && doc.deletedAt !== null,
    )

    expect(deleted).toBeDefined()
    expect(deleted?.type).toBe('rate')
    if (deleted?.type !== 'rate' || deleted.deletedAt === null) {
      throw new Error('no deleted rate kept')
    }
    expect(deleted.origin.source).toBe('manual')
    expect(deleted.deletedAt).toBeGreaterThan(deleted.origin.createdAt)
  })

  test('a mistyped then fixed transaction keeps only its fixed envelope', () => {
    const descriptions = transactionsOf(keptInto().envelopes).map((doc) => doc.description)

    expect(descriptions).toContain('Mistyped then fixed')
    expect(descriptions).not.toContain('Mistyped then fixd')
  })

  test('a 200-unit description with a surrogate pair and combining accent is kept as written', () => {
    const description = transactionsOf(keptInto().envelopes)
      .map((doc) => doc.description)
      .find((text) => text.includes('\u{1F382}') && text.includes('e\u0301'))

    expect(description).toBeDefined()
    expect(description?.length).toBe(200)
  })

  test('the kept amounts hold the largest CAD spend, its negative and whole yen', () => {
    const envelopes = keptInto().envelopes
    const transactions = transactionsOf(envelopes)
    const food = docsOf(envelopes).find(
      (doc) => doc.type === 'account' && doc.path === 'expenses:food',
    )
    const postings = transactions.flatMap((doc) => doc.postings)
    const big = 99_999_999_999

    expect(food).toBeDefined()
    expect(postings.some((p) => p.amount === format(big) && p.currency === 'CAD')).toBe(true)
    expect(postings.some((p) => p.amount === format(-big) && p.currency === 'CAD')).toBe(true)
    for (const posting of postings) {
      expect(posting.amount).toBe(format(cents(posting.amount)))
    }
    const yen = transactions.find(
      (doc) =>
        doc.postings.length >= 2 &&
        doc.postings.every((p) => p.currency === 'JPY') &&
        doc.postings.some((p) => p.accountId === food?.id),
    )
    expect(yen).toBeDefined()
    for (const posting of yen?.postings ?? []) {
      expect(fitsCurrency(cents(posting.amount), 'JPY')).toBe(true)
    }
  })

  test('a kept transaction has four postings in CAD and JPY that convert', () => {
    const transactions = transactionsOf(keptInto().envelopes)
    const multi = transactions.find(
      (doc) =>
        doc.postings.length === 4 &&
        new Set(doc.postings.map((p) => p.currency)).size === 2 &&
        doc.postings.some((p) => p.currency === 'CAD') &&
        doc.postings.some((p) => p.currency === 'JPY'),
    )

    expect(multi).toBeDefined()
    for (const currency of ['CAD', 'JPY']) {
      const total = (multi?.postings ?? [])
        .filter((p) => p.currency === currency)
        .reduce((sum, p) => sum + cents(p.amount), 0)
      expect(total).toBe(0)
    }
  })

  test('the kept setting is homeCurrency CAD', () => {
    const settings = docsOf(keptInto().envelopes).flatMap((doc) =>
      doc.type === 'setting' ? [doc] : [],
    )

    expect(settings.find((doc) => doc.name === 'homeCurrency')).toMatchObject({ chosen: 'CAD' })
  })

  test('the kept envelopes hold one per document releaseBook gives', () => {
    const { envelopes } = keptInto()
    const book = releaseBook({
      seed: '1',
      today: RELEASE_TODAY,
      nowMs: noonOf(RELEASE_TODAY),
      deviceId: '0123456789abcdef',
    })
    const documents = [
      ...book.accounts.values(),
      ...book.rates,
      ...book.entries.map((entry) => entry.final),
      book.home,
    ]

    expect(envelopes.length).toBe(documents.length)
  })
})
