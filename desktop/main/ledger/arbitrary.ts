// Generators of valid documents, for property tests only. A test checks that `readVersioned`
// accepts everything these make, unchanged, so they can't drift from what "valid" means.

import { ACCOUNT_KINDS, type AccountKind, rootOf } from '@have-fish/core/account-kind'
import { CURRENCIES } from '@have-fish/core/currencies'
import {
  type AccountDoc,
  type AccountOrigin,
  type AmountLayout,
  type BalanceCheckDoc,
  type BankFormatDoc,
  IMPORT_STATES,
  type ImportDoc,
  type PostingDoc,
  type RateDoc,
  SETTING_NAMES,
  type SettingDoc,
  type TransactionDoc,
  type TransactionOrigin,
} from '@have-fish/core/documents'
import { format } from '@have-fish/core/money'
import { readRate } from '@have-fish/core/rates'
import { MAX_COUNTER, MAX_WALL_MS, type Version } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import fc from 'fast-check'
import { rateId } from './rate-id'
import { settingId } from './setting-id'

/** Up to five of these sum to well under the largest amount a posting can carry. */
const MAX_LEG_CENTS = 10 ** 11

const deviceId = fc.stringMatching(/^[0-9a-f]{16}$/)

const version: fc.Arbitrary<Version> = fc.record({
  wallMs: fc.integer({ min: 0, max: MAX_WALL_MS }),
  counter: fc.integer({ min: 0, max: MAX_COUNTER }),
  deviceId,
})

const date = fc
  .date({ min: new Date(Date.UTC(1900, 0, 1)), max: new Date(Date.UTC(2999, 11, 31)) })
  .filter((d) => !Number.isNaN(d.getTime()))
  .map((d) => d.toISOString().slice(0, 10))

// Whole graphemes, so any text a person can type, but never a lone surrogate.
const text = fc.string({ unit: 'grapheme', maxLength: 30 })
const wordText = text.filter((s) => s.length > 0)

const made = { createdAt: fc.integer({ min: 0, max: MAX_WALL_MS }), deviceId }
const manual = fc.record({ source: fc.constant('manual'), ...made })
const system = fc.record({ source: fc.constant('system'), ...made })
const imported = fc.record({
  source: fc.constant('import'),
  ...made,
  file: text.filter((s) => s.length > 0),
  line: fc.integer({ min: 1, max: 1_000_000 }),
  text,
  importId: fc.uuid(),
})

export const transactionOrigin: fc.Arbitrary<TransactionOrigin> = fc.oneof(manual, imported, system)
export const accountOrigin: fc.Arbitrary<AccountOrigin> = fc.oneof(manual, system)

const deletedAt = fc.integer({ min: 0, max: MAX_WALL_MS })

// Everyday amounts as often as huge ones, which pass 2^31 cents.
const cents = fc.oneof(
  fc.integer({ min: -100_000, max: 100_000 }),
  fc.integer({ min: -MAX_LEG_CENTS, max: MAX_LEG_CENTS }),
)

/** One currency's legs: one to five amounts, then the leg that brings them to zero. */
function legsIn(currency: string, maxLegs: number): fc.Arbitrary<PostingDoc[]> {
  return fc
    .array(cents, {
      minLength: 1,
      maxLength: maxLegs - 1,
    })
    .chain((amounts) =>
      fc
        .array(fc.uuid(), { minLength: amounts.length + 1, maxLength: amounts.length + 1 })
        .map((accountIds) =>
          [...amounts, -amounts.reduce((a, b) => a + b, 0)].map((cents, i) => ({
            accountId: accountIds[i] ?? '',
            amount: format(cents),
            currency,
          })),
        ),
    )
}

/** Two to six legs in one to three currencies, each currency summing to zero, in any order. */
const postings: fc.Arbitrary<PostingDoc[]> = fc
  .uniqueArray(fc.constantFrom(...CURRENCIES), { minLength: 1, maxLength: 3 })
  .chain((currencies) => {
    const perCurrency = Math.floor(6 / currencies.length)
    return fc.tuple(...currencies.map((c) => legsIn(c, perCurrency)))
  })
  .chain((groups) => {
    const legs = groups.flat()
    return fc.shuffledSubarray(legs, { minLength: legs.length, maxLength: legs.length })
  })

// Keys in the schema's order, so a document compares equal as JSON text too.
const liveTransaction: fc.Arbitrary<TransactionDoc> = fc.record({
  type: fc.constant('transaction'),
  id: fc.uuid(),
  date,
  description: text,
  postings,
  ruleId: fc.option(fc.uuid(), { nil: null }),
  deletedAt: fc.constant(null),
  origin: transactionOrigin,
})

const tombstone: fc.Arbitrary<TransactionDoc> = fc.record({
  type: fc.constant('transaction'),
  id: fc.uuid(),
  date,
  description: text,
  postings: fc.constant([]),
  ruleId: fc.option(fc.uuid(), { nil: null }),
  deletedAt,
  origin: transactionOrigin,
})

/** Mostly live transactions, some tombstones. */
export const transaction: fc.Arbitrary<Versioned<TransactionDoc>> = fc.record({
  doc: fc.oneof({ arbitrary: liveTransaction, weight: 4 }, { arbitrary: tombstone, weight: 1 }),
  version,
})

const segment = text.filter((s) => s.length > 0 && s === s.trim() && !s.includes(':'))

const accountDoc: fc.Arbitrary<AccountDoc> = fc
  .tuple(fc.constantFrom(...ACCOUNT_KINDS), fc.array(segment, { minLength: 1, maxLength: 3 }))
  .chain(([kind, segments]: [AccountKind, string[]]) =>
    fc.record({
      type: fc.constant('account'),
      id: fc.uuid(),
      path: fc.constant([rootOf(kind), ...segments].join(':')),
      kind: fc.constant(kind),
      currency: fc.option(fc.constantFrom(...CURRENCIES), { nil: null }),
      deletedAt: fc.option(deletedAt, { nil: null }),
      origin: accountOrigin,
    }),
  )

export const account: fc.Arbitrary<Versioned<AccountDoc>> = fc.record({
  doc: accountDoc,
  version,
})

const DAY_MS = 86_400_000

/** Plain decimal text, trailing zeros and all, that `readRate` takes: `'110.50'`, `'0.0091'`. */
const rateText = fc
  .tuple(fc.nat({ max: 999_999 }), fc.option(fc.stringMatching(/^\d{1,6}$/), { nil: null }))
  .map(([whole, places]) => (places === null ? `${whole}` : `${whole}.${places}`))
  .filter((r) => readRate(r).ok)

/** A typed rate, unpublished, or a fetched one published on its day or up to a week before. */
const rateDoc: fc.Arbitrary<RateDoc> = fc
  .record({
    date,
    pair: fc
      .tuple(fc.constantFrom(...CURRENCIES), fc.constantFrom(...CURRENCIES))
      .filter(([from, to]) => from !== to),
    rate: rateText,
    publishedBefore: fc.integer({ min: 0, max: 7 }),
    deletedAt: fc.option(deletedAt, { nil: null }),
    origin: accountOrigin,
  })
  .map(({ date, pair: [from, to], rate, publishedBefore, deletedAt, origin }): RateDoc => {
    const published =
      origin.source === 'manual'
        ? null
        : new Date(Date.parse(date) - publishedBefore * DAY_MS).toISOString().slice(0, 10)
    const r = { date, from, to, rate, published, deletedAt, origin }
    // Keys in the schema's order, so a document compares equal as JSON text too.
    return { type: 'rate', id: rateId(r), ...r }
  })

export const rate: fc.Arbitrary<Versioned<RateDoc>> = fc.record({ doc: rateDoc, version })

/** A home currency, or any setting a later version adds, its id derived from its name. */
const settingDoc: fc.Arbitrary<SettingDoc> = fc
  .record({
    name: fc.constantFrom(...SETTING_NAMES),
    chosen: fc.constantFrom(...CURRENCIES),
    deletedAt: fc.option(deletedAt, { nil: null }),
    origin: accountOrigin,
  })
  .map(
    ({ name, chosen, deletedAt, origin }): SettingDoc => ({
      type: 'setting',
      id: settingId(name),
      name,
      chosen,
      deletedAt,
      origin,
    }),
  )

export const setting: fc.Arbitrary<Versioned<SettingDoc>> = fc.record({
  doc: settingDoc,
  version,
})

const importDoc: fc.Arbitrary<ImportDoc> = fc
  .record({
    id: fc.uuid(),
    file: text.filter((s) => s.length > 0),
    hash: fc.stringMatching(/^[0-9a-f]{64}$/),
    accountId: fc.uuid(),
    formatId: fc.option(fc.uuid(), { nil: null }),
    from: date,
    to: date,
    written: fc.nat(),
    skipped: fc.nat(),
    state: fc.constantFrom(...IMPORT_STATES),
    deletedAt: fc.option(deletedAt, { nil: null }),
    origin: accountOrigin,
  })
  // Keys in the schema's order, so a document compares equal as JSON text too.
  .map(
    (d): ImportDoc =>
      d.to < d.from ? { type: 'import', ...d, from: d.to, to: d.from } : { type: 'import', ...d },
  )

export const anyImport: fc.Arbitrary<Versioned<ImportDoc>> = fc.record({
  doc: importDoc,
  version,
})

const headerNames = fc.uniqueArray(wordText, {
  minLength: 3,
  maxLength: 10,
})

const bankFormatHeader = fc
  .tuple(headerNames, fc.boolean())
  .map(([names, blank]) => (blank ? [...names, ''] : names))

// From the header's named columns: date, amount, description, and maybe the other picks; words
// distinct within a layout, and byCurrency codes and accounts distinct.
const bankFormatDoc: fc.Arbitrary<BankFormatDoc> = bankFormatHeader.chain((header) => {
  const named = header.filter((name) => name !== '')
  return fc
    .record({
      picks: fc.shuffledSubarray(named, { minLength: named.length, maxLength: named.length }),
      id: fc.uuid({ version: 4 }),
      accountId: fc.uuid({ version: 4 }),
      kind: fc.constantFrom('signed', 'liability', 'direction'),
      currency: fc.boolean(),
      status: fc.boolean(),
      paid: fc.boolean(),
      fee: fc.boolean(),
      feeCurrency: fc.boolean(),
      on: fc.constantFrom('top', 'part'),
      inWord: fc.boolean(),
      moveWord: fc.boolean(),
      through: fc.boolean(),
      statusLeftOut: fc.boolean(),
      leftOut: fc.constantFrom(0, 1, 2),
      throughCount: fc.constantFrom(0, 1, 2),
      statusLeftOutCount: fc.constantFrom(0, 1, 2),
      words: fc.uniqueArray(wordText, {
        minLength: 9,
        maxLength: 9,
        selector: (s) => s.toLowerCase(),
      }),
      deletedAt: fc.option(deletedAt, { nil: null }),
      origin: accountOrigin,
    })
    .chain((base) => {
      const codes = fc.uniqueArray(fc.constantFrom(...CURRENCIES), { maxLength: 3 })
      const ids = fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 3, maxLength: 3 })
      return fc.tuple(codes, ids).map(([currencies, accounts]) => {
        let at = 0
        let w = 0
        const next = () => base.picks[at++] ?? ''
        const left = () => base.picks.length - at
        const word = () => base.words[w++] ?? ''
        const dateColumn = next()
        const amountColumn = next()
        const description = next()
        const kind: AmountLayout['kind'] =
          base.kind === 'direction' && left() > 0
            ? 'direction'
            : base.kind === 'liability'
              ? 'liability'
              : 'signed'
        const directionColumn = kind === 'direction' ? next() : null
        const currencyColumn = base.currency && left() > 0 ? next() : null
        const statusColumn = base.status && left() > 0 ? next() : null
        const paid = base.paid && left() >= 2 ? { amount: next(), currency: next() } : null
        let fee: { amount: string; currency: string | null; on: 'top' | 'part' } | null = null
        if (base.fee && left() > 0) {
          const amount = next()
          const currency = base.feeCurrency && left() > 0 ? next() : null
          fee = { amount, currency, on: base.on }
        }
        const amount =
          kind === 'direction'
            ? {
                kind,
                column: amountColumn,
                direction: directionColumn ?? '',
                outWord: word(),
                inWord: base.inWord ? word() : null,
                moveWord: base.moveWord ? word() : null,
                leftOut: Array.from({ length: base.leftOut }, () => word()),
              }
            : { kind, column: amountColumn }
        const status =
          statusColumn === null
            ? null
            : {
                column: statusColumn,
                through: Array.from({ length: base.through ? base.throughCount : 0 }, () => word()),
                leftOut: Array.from(
                  { length: base.statusLeftOut ? base.statusLeftOutCount : 0 },
                  () => word(),
                ),
              }
        const byCurrency = currencies
          .map((currency, i) => ({ currency, accountId: accounts[i] ?? '' }))
          .filter((entry) => entry.accountId !== base.accountId)
        // Keys in the schema's order, so a document compares equal as JSON text too.
        return {
          type: 'bankFormat',
          id: base.id,
          accountId: base.accountId,
          header,
          date: { kind: 'iso', column: dateColumn },
          amount,
          description,
          currency: currencyColumn,
          status,
          paid,
          fee,
          byCurrency,
          deletedAt: base.deletedAt,
          origin: base.origin,
        }
      })
    })
})

export const bankFormat: fc.Arbitrary<Versioned<BankFormatDoc>> = fc.record({
  doc: bankFormatDoc,
  version,
})

const balanceCheckDoc: fc.Arbitrary<BalanceCheckDoc> = fc.record({
  type: fc.constant('balanceCheck'),
  id: fc.uuid(),
  accountId: fc.uuid(),
  date,
  amount: cents.map((c) => format(c)),
  currency: fc.constantFrom(...CURRENCIES),
  deletedAt: fc.option(deletedAt, { nil: null }),
  origin: accountOrigin,
})

export const balanceCheck: fc.Arbitrary<Versioned<BalanceCheckDoc>> = fc.record({
  doc: balanceCheckDoc,
  version,
})
