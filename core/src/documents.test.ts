import { describe, expect, it, vi } from 'vitest'
import {
  type AccountDoc,
  AccountOriginSchema,
  AccountSchema,
  DOCUMENT_TYPES,
  DocumentSchema,
  type ImportDoc,
  PostingSchema,
  type RateDoc,
  readDocument,
  readShape,
  type SettingDoc,
  type TransactionDoc,
  TransactionOriginSchema,
  TransactionSchema,
} from './documents'
import { A, C, IMPORTED, MADE, MANUAL, SYSTEM, UUID } from './documents.fixtures'
import { failure } from './outcome'
import { MAX_WALL_MS } from './version'

const B = '697100f4-7ad0-4d4c-bc61-b61abbf3dd6f'
const RULE = '5f0c3a9e-2b7d-4e1a-9c6f-8d4b2a7e1f03'

const SPEND = {
  type: 'transaction',
  id: UUID,
  date: '1998-12-01',
  description: '90s stuff',
  postings: [
    { accountId: A, amount: '59.99', currency: 'CAD' },
    { accountId: B, amount: '-59.99', currency: 'CAD' },
  ],
  ruleId: null,
  deletedAt: null,
  origin: MANUAL,
} as const

const ACCOUNT = {
  type: 'account',
  id: UUID,
  path: 'expenses:coffee:beans',
  kind: 'category',
  currency: null,
  deletedAt: null,
  origin: SYSTEM,
} as const

const RATE: RateDoc = {
  type: 'rate',
  id: 'c0ffee00-1234-5abc-8def-0123456789ab',
  date: '2026-11-05',
  from: 'CAD',
  to: 'JPY',
  rate: '110.5',
  published: null,
  deletedAt: null,
  origin: MANUAL,
}

const SETTING: SettingDoc = {
  type: 'setting',
  id: '8c9a2f1d-7b3e-5a4c-8d6f-0e1a2b3c4d5e',
  name: 'homeCurrency',
  chosen: 'CAD',
  deletedAt: null,
  origin: MANUAL,
}

const TD_IMPORT: ImportDoc = {
  type: 'import',
  id: UUID,
  file: 'td-oct.csv',
  hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  accountId: A,
  formatId: null,
  from: '2026-10-01',
  to: '2026-10-31',
  written: 42,
  skipped: 3,
  state: 'open',
  deletedAt: null,
  origin: MANUAL,
}

describe('TransactionOriginSchema', () => {
  it.each([
    ['manual', MANUAL],
    ['import', IMPORTED],
    ['system', SYSTEM],
  ])('accepts a %s origin', (_title, origin) => {
    expect(TransactionOriginSchema.safeParse(origin)).toStrictEqual({ success: true, data: origin })
  })

  it('accepts the nil UUID as an import id', () => {
    const nil = { ...IMPORTED, importId: '00000000-0000-0000-0000-000000000000' }
    expect(TransactionOriginSchema.safeParse(nil)).toStrictEqual({ success: true, data: nil })
  })

  it.each([
    ['an unknown source', { ...MANUAL, source: 'fish-pie' }],
    ['no source', MADE],
    ['an import without its file', { ...IMPORTED, file: undefined }],
    ['an import with an empty file name', { ...IMPORTED, file: '' }],
    ['an import without its line', { ...IMPORTED, line: undefined }],
    ['an import on line 0', { ...IMPORTED, line: 0 }],
    ['an import on a fractional line', { ...IMPORTED, line: 1.5 }],
    ['an import without its text', { ...IMPORTED, text: undefined }],
    ['an import without its import id', { ...IMPORTED, importId: undefined }],
    ['an import whose import id is not a uuid', { ...IMPORTED, importId: 'td-oct' }],
    ['a manual origin with an import id', { ...MANUAL, importId: C }],
    ['a manual origin with a file', { ...MANUAL, file: 'td-oct.csv' }],
    ['no createdAt', { ...MANUAL, createdAt: undefined }],
    ['a negative createdAt', { ...MANUAL, createdAt: -1 }],
    ['a fractional createdAt', { ...MANUAL, createdAt: 1.5 }],
    ['no deviceId', { ...MANUAL, deviceId: undefined }],
    ['a deviceId that is not 16 hex', { ...MANUAL, deviceId: 'laptop' }],
  ])('refuses %s', (_title, origin) => {
    expect(TransactionOriginSchema.safeParse(origin).success).toBe(false)
  })
})

describe('AccountOriginSchema', () => {
  it.each([
    ['manual', MANUAL],
    ['system', SYSTEM],
  ])('accepts a %s origin', (_title, origin) => {
    expect(AccountOriginSchema.safeParse(origin)).toStrictEqual({ success: true, data: origin })
  })

  it('refuses an import: nothing imports accounts', () => {
    expect(AccountOriginSchema.safeParse(IMPORTED).success).toBe(false)
  })
})

describe('PostingSchema', () => {
  it('accepts a posting with its three fields', () => {
    const posting = { accountId: A, amount: '-12.50', currency: 'CAD' }
    expect(PostingSchema.safeParse(posting)).toStrictEqual({ success: true, data: posting })
  })
})

describe('TransactionSchema', () => {
  it('accepts a transaction with valid fields', () => {
    expect(TransactionSchema.safeParse(SPEND)).toStrictEqual({ success: true, data: SPEND })
  })
})

describe('AccountSchema', () => {
  it('accepts an account with valid fields', () => {
    expect(AccountSchema.safeParse(ACCOUNT)).toStrictEqual({ success: true, data: ACCOUNT })
  })
})

describe('readShape', () => {
  it('reads a valid transaction', () => {
    expect(readShape(SPEND)).toStrictEqual({
      ok: true,
      value: SPEND,
    })
  })

  it('reads a valid account', () => {
    expect(readShape(ACCOUNT)).toStrictEqual({
      ok: true,
      value: ACCOUNT,
    })
  })

  it.each([
    ['bad type', { ...SPEND, type: 'coffeebeans' }, 'type', 'invalid_union'],
    [
      'missing currency',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '59.99', currency: 'CAD' },
          { accountId: B, amount: '-59.99' },
        ],
      },
      'postings.1.currency',
      'invalid_type',
    ],
    ['id is not uuid', { ...SPEND, id: 'some-id' }, 'id', 'invalid_format'],
    [
      'amount is number not string',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: 59.99, currency: 'CAD' },
          { accountId: B, amount: -59.99, currency: 'CAD' },
        ],
      },
      'postings.0.amount',
      'invalid_type',
    ],
    ['extra field', { ...SPEND, weight: '60KG' }, 'weight', 'unrecognized_keys'],
    [
      'extra field in posting',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '59.99', year: '2021', currency: 'CAD' },
          { accountId: B, amount: '-59.99', year: '2021', currency: 'CAD' },
        ],
      },
      'postings.0.year',
      'unrecognized_keys',
    ],
    ['a transaction with no rule mark', { ...SPEND, ruleId: undefined }, 'ruleId', 'invalid_type'],
    ['a rule mark that is not a uuid', { ...SPEND, ruleId: 'rule-1' }, 'ruleId', 'invalid_format'],
    ['invalid account kind', { ...ACCOUNT, kind: 'piggybank' }, 'kind', 'invalid_value'],
    [
      'an account with no currency field',
      { ...ACCOUNT, currency: undefined },
      'currency',
      'invalid_type',
    ],
    ['no origin', { ...SPEND, origin: undefined }, 'origin', 'invalid_type'],
    [
      'an unknown source',
      { ...SPEND, origin: { ...MANUAL, source: 'fish-pie' } },
      'origin.source',
      'invalid_union',
    ],
    ['an imported account', { ...ACCOUNT, origin: IMPORTED }, 'origin.source', 'invalid_union'],
    [
      'an import without its file',
      { ...SPEND, origin: { ...IMPORTED, file: undefined } },
      'origin.file',
      'invalid_type',
    ],
    [
      'an import without its line',
      { ...SPEND, origin: { ...IMPORTED, line: undefined } },
      'origin.line',
      'invalid_type',
    ],
    [
      'an import without its text',
      { ...SPEND, origin: { ...IMPORTED, text: undefined } },
      'origin.text',
      'invalid_type',
    ],
    ['a deletedAt with a fraction', { ...ACCOUNT, deletedAt: 1.5 }, 'deletedAt', 'invalid_type'],
    ['a deletedAt before 1970', { ...ACCOUNT, deletedAt: -1 }, 'deletedAt', 'too_small'],
    [
      'a deletedAt past 9999',
      { ...SPEND, postings: [], deletedAt: MAX_WALL_MS + 1 },
      'deletedAt',
      'too_big',
    ],
  ])('refuses %s', (_title, document, path, issue) => {
    expect(readShape(document)).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: {
          path,
          issue,
        },
      },
    })
  })
})

// Half of a surrogate pair is what slicing a string mid-emoji leaves, and SQLite would store it
// as `�`, so the file would hold something other than what was written.
describe('text that isn’t well-formed', () => {
  const FIRST_HALF = '\ud83d'
  const SECOND_HALF = '\udc1f'

  it.each([
    ['a description', { ...SPEND, description: `fish ${FIRST_HALF}` }, 'description'],
    ['an account path', { ...ACCOUNT, path: `expenses:${SECOND_HALF}` }, 'path'],
    [
      'an import’s file',
      { ...SPEND, origin: { ...IMPORTED, file: `${FIRST_HALF}.csv` } },
      'origin.file',
    ],
    [
      'an import’s bank text',
      { ...SPEND, origin: { ...IMPORTED, text: `${SECOND_HALF}${FIRST_HALF}` } },
      'origin.text',
    ],
  ])('is refused in %s', (_title, document, path) => {
    expect(readShape(document)).toStrictEqual({
      ok: false,
      failure: { code: 'DOCUMENT_MALFORMED', details: { path, issue: 'invalid_format' } },
    })
  })

  it('a whole emoji is fine', () => {
    const spend = { ...SPEND, description: `fish ${FIRST_HALF}${SECOND_HALF}` }
    expect(readShape(spend)).toStrictEqual({ ok: true, value: spend })
  })
})

describe('readDocument', () => {
  it('reads a valid spend', () => {
    expect(readDocument(SPEND)).toStrictEqual({ ok: true, value: SPEND })
  })

  it('reads a transaction marked by a rule', () => {
    expect(readDocument({ ...SPEND, ruleId: RULE })).toStrictEqual({
      ok: true,
      value: { ...SPEND, ruleId: RULE },
    })
  })

  it('passes through a shape failure', () => {
    expect(readDocument({ ...SPEND, weight: '60KG' })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: {
          path: 'weight',
          issue: 'unrecognized_keys',
        },
      },
    })
  })

  it('tombstoned transaction has no postings', () => {
    const tombstone = { ...SPEND, deletedAt: 1760000000000, postings: [] }
    expect(readDocument(tombstone)).toStrictEqual({
      ok: true,
      value: tombstone,
    })
  })

  it.each([
    ['manual', MANUAL],
    ['import', IMPORTED],
    ['system', SYSTEM],
  ])('reads a spend whose origin is %s', (_title, origin) => {
    expect(readDocument({ ...SPEND, origin })).toStrictEqual({
      ok: true,
      value: { ...SPEND, origin },
    })
  })

  it.each([
    ['manual', MANUAL],
    ['system', SYSTEM],
  ])('reads an account whose origin is %s', (_title, origin) => {
    expect(readDocument({ ...ACCOUNT, origin })).toStrictEqual({
      ok: true,
      value: { ...ACCOUNT, origin },
    })
  })

  it('reads an account locked to one currency', () => {
    const card = { ...ACCOUNT, path: 'liabilities:visa', kind: 'card', currency: 'CAD' }
    expect(readDocument(card)).toStrictEqual({ ok: true, value: card })
  })

  it('reads a valid account', () => {
    expect(readDocument(ACCOUNT)).toStrictEqual({
      ok: true,
      value: ACCOUNT,
    })
  })

  it('reads a multicurrency conversion', () => {
    const conversion = {
      ...SPEND,
      postings: [
        { accountId: A, amount: '10.00', currency: 'CAD' },
        { accountId: B, amount: '-10.00', currency: 'CAD' },
        { accountId: B, amount: '7.00', currency: 'EUR' },
        { accountId: C, amount: '-7.00', currency: 'EUR' },
      ],
    }
    expect(readDocument(conversion)).toStrictEqual({ ok: true, value: conversion })
  })

  it.each([
    [
      'invalid date',
      {
        ...SPEND,
        date: '1998-02-30',
      },
      'DATE_INVALID',
      { date: '1998-02-30' },
    ],
    [
      'too few postings',
      {
        ...SPEND,
        postings: [{ accountId: A, amount: '15.50', currency: 'CAD' }],
      },
      'TOO_FEW_POSTINGS',
      undefined,
    ],
    [
      'unsupported currency',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '15.50', currency: 'ZZZ' },
          { accountId: B, amount: '-15.50', currency: 'ZZZ' },
        ],
      },
      'UNSUPPORTED_CURRENCY',
      { currency: 'ZZZ' },
    ],
    [
      'invalid amount',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '15.50.2', currency: 'CAD' },
          { accountId: B, amount: '-10.50', currency: 'CAD' },
        ],
      },
      'AMOUNT_INVALID',
      { amount: '15.50.2' },
    ],
    [
      'an amount with more places than a cent has',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '10.004', currency: 'CAD' },
          { accountId: B, amount: '-10.00', currency: 'CAD' },
        ],
      },
      'AMOUNT_INVALID',
      { amount: '10.004' },
    ],
    [
      'unbalanced postings',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '15.50', currency: 'CAD' },
          { accountId: B, amount: '-10.50', currency: 'CAD' },
        ],
      },
      'POSTINGS_DO_NOT_BALANCE',
      { currency: 'CAD', cents: 500 },
    ],
    [
      'tombstone with postings',
      { ...SPEND, deletedAt: 1760000000000 },
      'TOMBSTONE_HAS_POSTINGS',
      undefined,
    ],
    [
      'invalid account name',
      { ...ACCOUNT, path: 'expenses::coffee:::beans' },
      'PATH_INVALID',
      { path: 'expenses::coffee:::beans' },
    ],
    [
      'mismatched path root',
      { ...ACCOUNT, path: 'expenses:coffee:beans', kind: 'card' },
      'PATH_ROOT_MISMATCH',
      { path: 'expenses:coffee:beans', kind: 'card', expected: 'liabilities' },
    ],
    [
      'an account locked to an unsupported currency',
      { ...ACCOUNT, currency: 'XYZ' },
      'UNSUPPORTED_CURRENCY',
      { currency: 'XYZ' },
    ],
    [
      'an empty currency standing in for any',
      { ...ACCOUNT, currency: '' },
      'UNSUPPORTED_CURRENCY',
      { currency: '' },
    ],
  ])('refuses %s', (_title, document, code, details) => {
    expect(readDocument(document)).toStrictEqual({
      ok: false,
      failure: {
        code,
        details,
      },
    })
  })
})

describe('canonical form', () => {
  it.each([
    [
      '5.0',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '5.0', currency: 'CAD' },
          { accountId: B, amount: '-5.0', currency: 'CAD' },
        ],
      },
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '5.00', currency: 'CAD' },
          { accountId: B, amount: '-5.00', currency: 'CAD' },
        ],
      },
    ],
    [
      '5.000',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '5.000', currency: 'CAD' },
          { accountId: B, amount: '-5.000', currency: 'CAD' },
        ],
      },
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '5.00', currency: 'CAD' },
          { accountId: B, amount: '-5.00', currency: 'CAD' },
        ],
      },
    ],
    [
      '5',
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '5', currency: 'CAD' },
          { accountId: B, amount: '-5', currency: 'CAD' },
        ],
      },
      {
        ...SPEND,
        postings: [
          { accountId: A, amount: '5.00', currency: 'CAD' },
          { accountId: B, amount: '-5.00', currency: 'CAD' },
        ],
      },
    ],
  ])(
    '%s is transformed to canonical form, readDocument is idempotent',
    (_title, inputDoc, canonicalDoc) => {
      expect(readDocument(inputDoc)).toStrictEqual({ ok: true, value: canonicalDoc })
      expect(readDocument(canonicalDoc)).toStrictEqual({ ok: true, value: canonicalDoc })
    },
  )

  it('keeps the rule mark while it writes the amounts canonically', () => {
    const loose = {
      ...SPEND,
      ruleId: RULE,
      postings: [
        { accountId: A, amount: '5.0', currency: 'CAD' },
        { accountId: B, amount: '-5.0', currency: 'CAD' },
      ],
    }
    const canonical = {
      ...SPEND,
      ruleId: RULE,
      postings: [
        { accountId: A, amount: '5.00', currency: 'CAD' },
        { accountId: B, amount: '-5.00', currency: 'CAD' },
      ],
    }
    expect(readDocument(loose)).toStrictEqual({ ok: true, value: canonical })
  })
})

describe('readDocument of a rate', () => {
  it('reads a typed rate as it came, with no canonical form', () => {
    expect(readDocument(RATE)).toStrictEqual({ ok: true, value: RATE })
  })

  it("keeps a rate's text as written, trailing zero and all", () => {
    const typed = { ...RATE, rate: '110.50' }
    expect(readDocument(typed)).toStrictEqual({ ok: true, value: typed })
  })

  it('refuses a rate from a currency to itself', () => {
    expect(readDocument({ ...RATE, to: 'CAD' })).toStrictEqual(
      failure('RATE_SAME_CURRENCY', { currency: 'CAD' }),
    )
  })

  it("refuses a rate into a currency it doesn't know", () => {
    expect(readDocument({ ...RATE, to: 'YEN' })).toStrictEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: 'YEN' }),
    )
  })

  it("refuses a rate from a currency it doesn't know", () => {
    expect(readDocument({ ...RATE, from: 'YEN' })).toStrictEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: 'YEN' }),
    )
  })

  it('refuses a rate on a day the calendar lacks', () => {
    expect(readDocument({ ...RATE, date: '2026-02-30' })).toStrictEqual(
      failure('DATE_INVALID', { date: '2026-02-30' }),
    )
  })

  it('refuses a rate that is no number', () => {
    expect(readDocument({ ...RATE, rate: 'abc' })).toStrictEqual(
      failure('RATE_INVALID', { rate: 'abc' }),
    )
  })

  it('refuses a rate of zero', () => {
    expect(readDocument({ ...RATE, rate: '0' })).toStrictEqual(
      failure('RATE_INVALID', { rate: '0' }),
    )
  })

  it('refuses a rate written with a sign, which readRate alone would take', () => {
    expect(readDocument({ ...RATE, rate: '+110.5' })).toStrictEqual(
      failure('RATE_INVALID', { rate: '+110.5' }),
    )
  })

  it('refuses a rate written with an exponent, which readRate alone would take', () => {
    expect(readDocument({ ...RATE, rate: '1.105e2' })).toStrictEqual(
      failure('RATE_INVALID', { rate: '1.105e2' }),
    )
  })

  it('refuses a rate written with no whole part, which readRate alone would take', () => {
    expect(readDocument({ ...RATE, rate: '.08' })).toStrictEqual(
      failure('RATE_INVALID', { rate: '.08' }),
    )
  })

  it('reads a fetched rate published on an earlier day', () => {
    const fetched = { ...RATE, date: '2026-11-08', published: '2026-11-06', origin: SYSTEM }
    expect(readDocument(fetched)).toStrictEqual({ ok: true, value: fetched })
  })

  it('refuses a rate published after its day', () => {
    expect(
      readDocument({ ...RATE, date: '2026-11-08', published: '2026-11-09', origin: SYSTEM }),
    ).toStrictEqual(failure('DATE_INVALID', { date: '2026-11-09' }))
  })

  it('refuses a published day the calendar lacks, though it sorts before the rate', () => {
    expect(readDocument({ ...RATE, published: '2026-02-30', origin: SYSTEM })).toStrictEqual(
      failure('DATE_INVALID', { date: '2026-02-30' }),
    )
  })

  it('refuses an import origin: nothing imports a rate', () => {
    expect(readDocument({ ...RATE, origin: IMPORTED })).toStrictEqual(
      failure('DOCUMENT_MALFORMED', { path: 'origin.source', issue: 'invalid_union' }),
    )
  })

  it('refuses a published day on a typed rate: only a fetched rate has one', () => {
    expect(readDocument({ ...RATE, published: '2026-11-04' })).toStrictEqual(
      failure('RATE_PUBLISHED_TYPED', { published: '2026-11-04' }),
    )
  })

  it('refuses a fetched rate with no published day: every fetched rate has one', () => {
    expect(readDocument({ ...RATE, origin: SYSTEM })).toStrictEqual(
      failure('RATE_PUBLISHED_MISSING', { date: '2026-11-05' }),
    )
  })
})

describe('readDocument of a setting', () => {
  it('reads a home currency as it came', () => {
    expect(readDocument(SETTING)).toStrictEqual({ ok: true, value: SETTING })
  })

  it("refuses a setting name it doesn't know", () => {
    expect(readDocument({ ...SETTING, name: 'theme' })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'name', issue: 'invalid_value' },
      },
    })
  })

  it.each([
    ["a code it doesn't know", 'XYZ'],
    ['empty', ''],
  ])('refuses a chosen that is no currency: %s', (_why, chosen) => {
    expect(readDocument({ ...SETTING, chosen })).toStrictEqual(
      failure('UNSUPPORTED_CURRENCY', { currency: chosen }),
    )
  })

  it('refuses a setting with no chosen at all', () => {
    expect(readDocument({ ...SETTING, chosen: null })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'chosen', issue: 'invalid_type' },
      },
    })
  })
})

describe('readDocument of an import', () => {
  it('reads an import as it came', () => {
    expect(readDocument(TD_IMPORT)).toStrictEqual({ ok: true, value: TD_IMPORT })
  })

  it('reads a format id, and refuses one that is not a uuid', () => {
    expect(readDocument({ ...TD_IMPORT, formatId: B })).toStrictEqual({
      ok: true,
      value: { ...TD_IMPORT, formatId: B },
    })
    expect(readDocument({ ...TD_IMPORT, formatId: 'td' })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'formatId', issue: 'invalid_format' },
      },
    })
  })

  it('reads an open or finished import, and refuses another state', () => {
    expect(readDocument({ ...TD_IMPORT, state: 'finished' })).toStrictEqual({
      ok: true,
      value: { ...TD_IMPORT, state: 'finished' },
    })
    expect(readDocument({ ...TD_IMPORT, state: 'done' })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'state', issue: 'invalid_value' },
      },
    })
  })

  it.each([
    ['uppercase', TD_IMPORT.hash.toUpperCase()],
    ['63 characters', TD_IMPORT.hash.slice(1)],
    ['65 characters', `${TD_IMPORT.hash}0`],
    ['not hex', 'g'.repeat(64)],
  ])('refuses a hash that is not 64 lowercase hex: %s', (_why, hash) => {
    expect(readDocument({ ...TD_IMPORT, hash })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'hash', issue: 'invalid_format' },
      },
    })
  })

  it('refuses an import with an empty file name', () => {
    expect(readDocument({ ...TD_IMPORT, file: '' })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'file', issue: 'too_small' },
      },
    })
  })

  it('refuses a negative count, and reads zero counts', () => {
    expect(readDocument({ ...TD_IMPORT, written: -1 })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'written', issue: 'too_small' },
      },
    })
    expect(readDocument({ ...TD_IMPORT, skipped: -1 })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'skipped', issue: 'too_small' },
      },
    })
    expect(readDocument({ ...TD_IMPORT, written: 0, skipped: 0 })).toStrictEqual({
      ok: true,
      value: { ...TD_IMPORT, written: 0, skipped: 0 },
    })
  })

  it('refuses a count that is not a whole number', () => {
    expect(readDocument({ ...TD_IMPORT, written: 1.5 })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'written', issue: 'invalid_type' },
      },
    })
    expect(readDocument({ ...TD_IMPORT, skipped: 1.5 })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'skipped', issue: 'invalid_type' },
      },
    })
  })

  it('refuses an account id that is not a uuid', () => {
    expect(readDocument({ ...TD_IMPORT, accountId: 'td' })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'accountId', issue: 'invalid_format' },
      },
    })
  })

  it('refuses a stored progress field', () => {
    expect(readDocument({ ...TD_IMPORT, progress: 3 })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'progress', issue: 'unrecognized_keys' },
      },
    })
  })

  it('reads a system origin and refuses an imported one', () => {
    expect(readDocument({ ...TD_IMPORT, origin: SYSTEM })).toStrictEqual({
      ok: true,
      value: { ...TD_IMPORT, origin: SYSTEM },
    })
    expect(readDocument({ ...TD_IMPORT, origin: IMPORTED })).toStrictEqual({
      ok: false,
      failure: {
        code: 'DOCUMENT_MALFORMED',
        details: { path: 'origin.source', issue: 'invalid_union' },
      },
    })
  })

  it('refuses a day the calendar lacks, as from or to', () => {
    expect(readDocument({ ...TD_IMPORT, from: '2026-02-30' })).toStrictEqual(
      failure('DATE_INVALID', { date: '2026-02-30' }),
    )
    expect(readDocument({ ...TD_IMPORT, to: '2026-11-31' })).toStrictEqual(
      failure('DATE_INVALID', { date: '2026-11-31' }),
    )
  })

  it('refuses an import whose last day is before its first', () => {
    expect(readDocument({ ...TD_IMPORT, from: '2026-10-31', to: '2026-10-01' })).toStrictEqual(
      failure('DATE_INVALID', { date: '2026-10-01' }),
    )
  })

  it('reads an import that covers one day', () => {
    const oneDay = { ...TD_IMPORT, from: '2026-10-31', to: '2026-10-31' }
    expect(readDocument(oneDay)).toStrictEqual({ ok: true, value: oneDay })
  })
})

describe('JSON round trip', () => {
  it.each([
    ['transaction doc', SPEND],
    ['account doc', ACCOUNT],
    ['imported transaction', { ...SPEND, origin: IMPORTED }],
    ['marked transaction', { ...SPEND, ruleId: RULE }],
    ['import doc', { ...TD_IMPORT, formatId: B, state: 'finished' }],
    ['tombstoned transaction', { ...SPEND, deletedAt: 1760000000000, postings: [] }],
  ])('%s is read back without change', (_title, doc) => {
    const jsonWire = JSON.parse(JSON.stringify(doc))
    expect(readDocument(jsonWire)).toStrictEqual({ ok: true, value: doc })
  })
})

describe('DOCUMENT_TYPES', () => {
  it("has an entry for each of DocumentSchema's types, and no other", () => {
    const types = DocumentSchema.options.map((o) => o.shape.type.value).sort()
    expect(Object.keys(DOCUMENT_TYPES).sort()).toEqual([
      'account',
      'balanceCheck',
      'bankFormat',
      'import',
      'rate',
      'setting',
      'transaction',
    ])
    expect(Object.keys(DOCUMENT_TYPES).sort()).toEqual(types)
  })

  it('ranks an account before a transaction', () => {
    expect(DOCUMENT_TYPES.account.rank).toBe(0)
    expect(DOCUMENT_TYPES.transaction.rank).toBe(1)
  })

  it('ranks a rate after an account and a transaction', () => {
    expect(DOCUMENT_TYPES.rate.rank).toBe(2)
  })

  it('ranks a setting after a rate', () => {
    expect(DOCUMENT_TYPES.setting.rank).toBe(3)
    expect(DOCUMENT_TYPES.rate.rank).toBe(2)
  })

  it('ranks an import after a setting', () => {
    expect(DOCUMENT_TYPES.import.rank).toBe(4)
    expect(DOCUMENT_TYPES.setting.rank).toBe(3)
  })

  it('ranks a bank format after an import', () => {
    expect(DOCUMENT_TYPES.bankFormat.rank).toBe(5)
    expect(DOCUMENT_TYPES.import.rank).toBe(4)
  })

  it("readDocument reads a valid account and a valid transaction through its type's check", () => {
    const checks = {
      account: vi.spyOn(DOCUMENT_TYPES.account, 'check'),
      transaction: vi.spyOn(DOCUMENT_TYPES.transaction, 'check'),
    }
    expect(readDocument(ACCOUNT)).toStrictEqual({ ok: true, value: ACCOUNT })
    expect(readDocument(SPEND)).toStrictEqual({ ok: true, value: SPEND })
    expect(checks.account).toHaveBeenCalledExactlyOnceWith(ACCOUNT)
    expect(checks.transaction).toHaveBeenCalledExactlyOnceWith(SPEND)
    vi.restoreAllMocks()
  })

  it("a transaction's tombstone takes its postings off and sets deletedAt", () => {
    const spend: TransactionDoc = { ...SPEND, postings: [...SPEND.postings] }
    expect(DOCUMENT_TYPES.transaction.tombstone(spend, 1700)).toStrictEqual({
      ...SPEND,
      postings: [],
      deletedAt: 1700,
    })
  })

  it("a transaction's tombstone keeps its rule mark", () => {
    const spend: TransactionDoc = { ...SPEND, ruleId: RULE, postings: [...SPEND.postings] }
    expect(DOCUMENT_TYPES.transaction.tombstone(spend, 1700)).toStrictEqual({
      ...SPEND,
      ruleId: RULE,
      postings: [],
      deletedAt: 1700,
    })
  })

  it("an account's tombstone sets deletedAt and keeps all else", () => {
    const account: AccountDoc = { ...ACCOUNT }
    expect(DOCUMENT_TYPES.account.tombstone(account, 1700)).toStrictEqual({
      ...ACCOUNT,
      deletedAt: 1700,
    })
  })

  it("a rate's tombstone sets deletedAt and keeps all else", () => {
    const fetched: RateDoc = { ...RATE, published: '2026-11-04', origin: SYSTEM }
    expect(DOCUMENT_TYPES.rate.tombstone(fetched, 1700)).toStrictEqual({
      ...fetched,
      deletedAt: 1700,
    })
  })

  it("a setting's tombstone sets deletedAt, keeps its chosen, and reads", () => {
    const tombstoned = DOCUMENT_TYPES.setting.tombstone(SETTING, 1700)
    expect(tombstoned).toStrictEqual({ ...SETTING, deletedAt: 1700 })
    expect(readDocument(tombstoned)).toStrictEqual({ ok: true, value: tombstoned })
  })

  it("an import's tombstone sets deletedAt, keeps all else, and reads", () => {
    const tombstoned = DOCUMENT_TYPES.import.tombstone(TD_IMPORT, 1700)
    expect(tombstoned).toStrictEqual({ ...TD_IMPORT, deletedAt: 1700 })
    expect(readDocument(tombstoned)).toStrictEqual({ ok: true, value: tombstoned })
  })
})
