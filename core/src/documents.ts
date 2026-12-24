import { z } from 'zod'
import { ACCOUNT_KINDS } from './account-kind'
import {
  canonicalize,
  canonicalizeBalanceCheck,
  checkAccount,
  checkBalanceCheck,
  checkBankFormat,
  checkImport,
  checkRate,
  checkSetting,
  checkTransaction,
} from './document-checks'
import { firstIssue } from './first-issue'
import type { Outcome } from './outcome'
import { failure } from './outcome'
import { MAX_WALL_MS, VersionSchema } from './version'

/** UTC ms, 1970 to the end of 9999, like a version's time. */
const utcMs = z.int().min(0).max(MAX_WALL_MS)

/** Text SQLite stores as written: half of a surrogate pair would come back as `�`. */
const text = z.stringFormat('well_formed', (s) => s.isWellFormed())
const word = text.min(1)

// Who made the document and when. Set once: an edit carries it through unchanged.
const made = {
  /** UTC ms. The document's creation, never a later edit's. */
  createdAt: utcMs,
  /** The maker's device, never a later editor's. */
  deviceId: VersionSchema.shape.deviceId,
}

const ManualOrigin = z.strictObject({ source: z.literal('manual'), ...made })

/** Made by the app itself: the default wallet, equity accounts. */
const SystemOrigin = z.strictObject({ source: z.literal('system'), ...made })

/** One line of a bank statement. One import's documents share `createdAt`. */
const ImportOrigin = z.strictObject({
  source: z.literal('import'),
  ...made,
  /** The file's name as picked, not its path. */
  file: text.min(1),
  /** As an editor numbers it: from 1, with the header and anything above it counted. */
  line: z.int().min(1),
  /** The description as the bank wrote it. */
  text,
  /** Its import document's id; the nil UUID on a row imported before imports were documents. */
  importId: z.uuid(),
})

export const TransactionOriginSchema = z.discriminatedUnion('source', [
  ManualOrigin,
  ImportOrigin,
  SystemOrigin,
])
export type TransactionOrigin = z.infer<typeof TransactionOriginSchema>
export type OriginSource = TransactionOrigin['source']

/** Nothing imports accounts. */
export const AccountOriginSchema = z.discriminatedUnion('source', [ManualOrigin, SystemOrigin])
export type AccountOrigin = z.infer<typeof AccountOriginSchema>

export const PostingSchema = z.strictObject({
  accountId: z.uuid(),
  amount: z.string(),
  currency: z.string(),
  /** The day this account's bank says it moved, when not the transaction's day; else left out. */
  date: z.string().optional(),
})
export type PostingDoc = z.infer<typeof PostingSchema>

export const TransactionSchema = z.strictObject({
  type: z.literal('transaction'),
  id: z.uuid(),
  date: z.string(),
  description: text,
  postings: z.array(PostingSchema),
  /** The rule that filled its category in, or null. Changing the category by hand clears it. */
  ruleId: z.uuid().nullable(),
  deletedAt: utcMs.nullable(),
  /** On a deleted row only: the transfer this bank row is part of. A tombstone takes it off. */
  joinedInto: z.uuid().optional(),
  origin: TransactionOriginSchema,
})
export type TransactionDoc = z.infer<typeof TransactionSchema>

export const AccountSchema = z.strictObject({
  type: z.literal('account'),
  id: z.uuid(),
  path: text,
  kind: z.enum(ACCOUNT_KINDS),
  /** The one currency its postings carry, or null for any. */
  currency: z.string().nullable(),
  deletedAt: utcMs.nullable(),
  origin: AccountOriginSchema,
})
export type AccountDoc = z.infer<typeof AccountSchema>

export const RateSchema = z.strictObject({
  type: z.literal('rate'),
  /** Derived from the source, the day and the pair, so the day's rate again is a new version. */
  id: z.uuid(),
  /** The day it converts on. */
  date: z.string(),
  /** The currency converted from: one of it is `rate` of `to`. */
  from: z.string(),
  /** The currency converted into. */
  to: z.string(),
  /** The decimal as typed, a bare point given its 0, or as sent; never parsed: `'110.5'`. */
  rate: z.string(),
  /** The day a service published it: a day when fetched, null when typed. */
  published: z.string().nullable(),
  /** UTC ms; set means a tombstone. */
  deletedAt: utcMs.nullable(),
  /** Typed is `manual`, fetched is `system`. */
  origin: AccountOriginSchema,
})
export type RateDoc = z.infer<typeof RateSchema>

/** The settings a ledger holds one document each of. */
export const SETTING_NAMES = ['homeCurrency'] as const

export const SettingSchema = z.strictObject({
  type: z.literal('setting'),
  /** Derived from the name, so choosing the setting again is a new version of it. */
  id: z.uuid(),
  /** Which setting it is: one document per name. */
  name: z.enum(SETTING_NAMES),
  /** What was chosen: a code, for the home currency. Never null: clearing is a tombstone. */
  chosen: z.string(),
  /** UTC ms; set means a tombstone. */
  deletedAt: utcMs.nullable(),
  /** Typed here or set by the app: nothing imports or fetches a setting. */
  origin: AccountOriginSchema,
})
export type SettingDoc = z.infer<typeof SettingSchema>

/**
 * Signed, a card's way (above zero money out), or by a word in a column; a new one is a new member.
 */
export const AmountLayoutSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('signed'), column: text.min(1) }),
  z.strictObject({ kind: z.literal('liability'), column: text.min(1) }),
  z.strictObject({
    kind: z.literal('direction'),
    column: text.min(1),
    direction: text.min(1),
    outWord: word,
    inWord: word.nullable(),
    moveWord: word.nullable(),
    leftOut: z.array(word).max(255),
  }),
])
export type AmountLayout = z.infer<typeof AmountLayoutSchema>

/** A status column: the words that went through, and those met that didn't. */
export const StatusLayoutSchema = z.strictObject({
  column: text.min(1),
  through: z.array(word).max(255),
  leftOut: z.array(word).max(255),
})

/**
 * One column of dates, year first or the month by name; day first numbers would be a new member.
 */
export const DateLayoutSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('iso'), column: text.min(1) }),
])
export type DateLayout = z.infer<typeof DateLayoutSchema>

export const BankFormatSchema = z.strictObject({
  type: z.literal('bankFormat'),
  id: z.uuid(),
  /** The account it imports into. */
  accountId: z.uuid(),
  /** The file's header row as written, in its order, blank names kept. */
  header: z.array(text),
  date: DateLayoutSchema,
  amount: AmountLayoutSchema,
  /** The description's column, as its header writes it. */
  description: text.min(1),
  /** The currency's column, as its header writes it, or null for none. */
  currency: text.min(1).nullable(),
  /** The status column's words that went through, and those met that didn't, or null. */
  status: StatusLayoutSchema.nullable(),
  /** The columns of what a row paid in another currency and that currency's code, or null. */
  paid: z.strictObject({ amount: text.min(1), currency: text.min(1) }).nullable(),
  /** The fee's column, its currency's column or null for the account's, and on top or part. */
  fee: z
    .strictObject({
      amount: text.min(1),
      currency: text.min(1).nullable(),
      on: z.enum(['top', 'part']),
    })
    .nullable(),
  /** Each other currency's account: a currency code and an account id; empty for none. */
  byCurrency: z.array(z.strictObject({ currency: text, accountId: z.uuid() })).max(50),
  /** UTC ms; set means a tombstone. */
  deletedAt: utcMs.nullable(),
  /** Typed here or set by the app: nothing imports a bank format. */
  origin: AccountOriginSchema,
})
export type BankFormatDoc = z.infer<typeof BankFormatSchema>

/** Where an import stands: still being sorted, or marked finished. */
export const IMPORT_STATES = ['open', 'finished'] as const

const SHA256_HEX = /^[0-9a-f]{64}$/

export const ImportSchema = z.strictObject({
  type: z.literal('import'),
  id: z.uuid(),
  /** The file's name as picked, not its path. */
  file: text.min(1),
  /** SHA-256 of the file's bytes, in lowercase hex: a file imported before is known whole. */
  hash: z.string().regex(SHA256_HEX),
  /** The account it imports into: a file in two currencies is two accounts, two imports. */
  accountId: z.uuid(),
  /** The bank format it was read with, or null when its columns were mapped by hand. */
  formatId: z.uuid().nullable(),
  /** The first and last days its rows cover. */
  from: z.string(),
  to: z.string(),
  /** What the write found: rows written, and rows skipped as imported before. Never progress. */
  written: z.int().min(0),
  skipped: z.int().min(0),
  state: z.enum(IMPORT_STATES),
  /** UTC ms; set means a tombstone. */
  deletedAt: utcMs.nullable(),
  /** Typed here or set by the app: nothing imports or fetches an import. */
  origin: AccountOriginSchema,
})
export type ImportDoc = z.infer<typeof ImportSchema>

export const BalanceCheckSchema = z.strictObject({
  type: z.literal('balanceCheck'),
  /**
   * Derived from the account, the day and the currency, so the day's figure typed again is a new
   * version.
   */
  id: z.uuid(),
  accountId: z.uuid(),
  /** The day it holds at the end of. */
  date: z.string(),
  /**
   * What the account's own postings in `currency`, dated on or before `date`, add up to:
   * the ledger's sign, so a card owing 30.00 is -30.00
   */
  amount: z.string(),
  currency: z.string(),
  /** UTC ms; set means a tombstone. */
  deletedAt: utcMs.nullable(),
  /** Typed here or set by the app: nothing imports a check yet. */
  origin: AccountOriginSchema,
})
export type BalanceCheckDoc = z.infer<typeof BalanceCheckSchema>

export const DocumentSchema = z.discriminatedUnion('type', [
  TransactionSchema,
  AccountSchema,
  RateSchema,
  SettingSchema,
  BankFormatSchema,
  ImportSchema,
  BalanceCheckSchema,
])
export type LedgerDocument = z.infer<typeof DocumentSchema>

export function readShape(input: unknown): Outcome<LedgerDocument> {
  const result = DocumentSchema.safeParse(input)
  if (!result.success) return failure('DOCUMENT_MALFORMED', firstIssue(result.error))
  return { ok: true, value: result.data }
}

export function readDocument(input: unknown): Outcome<LedgerDocument> {
  const shape = readShape(input)
  if (!shape.ok) return shape
  return checked(shape.value.type, shape.value)
}

// Generic over the type, so indexing the table by a union type-checks.
const checked = <T extends DocumentTypeName>(type: T, doc: DocumentOf<T>) =>
  DOCUMENT_TYPES[type].check(doc)

export type DocumentTypeName = LedgerDocument['type']
export type DocumentOf<T extends DocumentTypeName> = Extract<LedgerDocument, { type: T }>

/** One type of document. A new type is a schema in DocumentSchema and an entry below. */
export type DocumentType<D extends LedgerDocument> = {
  /** Its checks, and its canonical form. */
  check(doc: D): Outcome<D>
  /** Lower applies first in a batch, and is sent first. */
  rank: number
  /** The document deleted at `now`, with anything a tombstone can't hold taken off. */
  tombstone(doc: D, now: number): D
}

/** A check that keeps the document as it was written: it has no canonical form. */
function asWritten<D extends LedgerDocument>(check: (doc: D) => Outcome<void>) {
  return (doc: D): Outcome<D> => {
    const result = check(doc)
    return result.ok ? { ok: true, value: doc } : result
  }
}

/** A tombstone that keeps every field: nothing in it is too big to keep. */
function markedDeleted<D extends LedgerDocument>(doc: D, now: number): D & { deletedAt: number } {
  return { ...doc, deletedAt: now }
}

export const DOCUMENT_TYPES: { [T in DocumentTypeName]: DocumentType<DocumentOf<T>> } = {
  account: {
    check: asWritten(checkAccount),
    rank: 0,
    tombstone: markedDeleted,
  },
  transaction: {
    check: (doc) => {
      const result = checkTransaction(doc)
      return result.ok ? { ok: true, value: canonicalize(doc) } : result
    },
    rank: 1,
    tombstone: (doc, now) => {
      const rest = { ...doc, postings: [], deletedAt: now }
      delete rest.joinedInto
      return rest
    },
  },
  rate: {
    check: asWritten(checkRate),
    rank: 2,
    tombstone: markedDeleted,
  },
  setting: {
    check: asWritten(checkSetting),
    rank: 3,
    tombstone: markedDeleted,
  },
  import: {
    check: asWritten(checkImport),
    rank: 4,
    tombstone: markedDeleted,
  },
  bankFormat: {
    check: asWritten(checkBankFormat),
    rank: 5,
    tombstone: markedDeleted,
  },
  balanceCheck: {
    check: (doc) => {
      const result = checkBalanceCheck(doc)
      return result.ok ? { ok: true, value: canonicalizeBalanceCheck(doc) } : result
    },
    rank: 6,
    tombstone: markedDeleted,
  },
}
