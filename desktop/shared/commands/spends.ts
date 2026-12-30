// What writing down and listing spends asks of main: each command's input, and what it answers.

import type { OriginSource } from '@have-fish/core/documents'
import type { ShapeName } from '@have-fish/core/shapes'
import { z } from 'zod'
import { date, type Money, typed } from './wire'

/**
 * Where the money goes: a category by name, without its root (`food:coffee`), one I've used or a
 * new one, empty for unsorted; or an account of mine by id, which makes it a transfer.
 */
const to = z.union([
  z.strictObject({ category: typed(200) }),
  z.strictObject({ account: z.uuid() }),
])

export type To = z.infer<typeof to>

/**
 * Where the money comes from: an account of mine by id; an income source by name, without its
 * root (`salary`), one I've used or a new one, which makes it income; or null for the account
 * used last on this machine, else the wallet.
 */
const from = z.union([z.uuid(), z.strictObject({ income: typed(200) })]).nullable()

export type From = z.infer<typeof from>

/**
 * `currency`, `charged`, `to`, `from` or `date` left out: unchanged. `from` is an income source by
 * name, as spend.write's From takes one, and only income takes it.
 */
const edit = z.strictObject({
  id: z.uuid(),
  amount: typed(64),
  description: typed(500),
  currency: typed(64).optional(),
  charged: typed(64).optional(),
  to: to.optional(),
  from: z.strictObject({ income: typed(200) }).optional(),
  date: date.optional(),
  /** The row a refusal listed that is the same money; null for none; left out: not asked. */
  join: z.uuid().nullable().optional(),
})

/** The most ids one transaction.get takes: more are asked a page at a time. */
export const MAX_IDS = 1000

export const spendInputs = {
  /** Money in, out, or between my accounts: which, `from` and `to` say. */
  'spend.write': z.strictObject({
    amount: typed(64),
    /** Left out: the account paying's, else the one it goes to's, else the home currency. */
    currency: typed(64).optional(),
    /** What the account paying gave, in its one currency, when the spend is in another. */
    charged: typed(64).optional(),
    /** What arrived, as typed, when money moves to an account of mine in another currency. */
    arrived: typed(64).optional(),
    description: typed(500),
    from: from.default(null),
    /** Left out: unsorted. */
    to: to.default({ category: '' }),
    /** Left out, or empty: today, where I am. */
    date: date.default(''),
  }),
  /** The account a spend written now with no `from` would come out of. */
  'spend.assumedFrom': z.strictObject({}),
  'spend.edit': edit,
  'spend.remove': z.strictObject({ id: z.uuid() }),
  /** `limit` rows of the ledger's list from row `from`, newest first: what a list draws. */
  'transaction.page': z.strictObject({
    from: z.number().int().min(0),
    limit: z.number().int().min(1).max(500),
  }),
  /** Where a transaction is in the list, so the window can show it however far down. */
  'transaction.position': z.strictObject({ id: z.uuid() }),
  /** Every day of the list and its count: where its day bands fall. */
  'transaction.days': z.strictObject({}),
  /** The live ones of these, in the list's order. */
  'transaction.get': z.strictObject({ ids: z.array(z.uuid()).max(MAX_IDS) }),
  /** What a statement says an account held at the end of a day, written as a balance check. */
  'balanceCheck.write': z.strictObject({
    accountId: z.uuid(),
    /** Left out, or empty: today, where I am. */
    date: date.default(''),
    /** As typed, in the ledger's sign, with its code after it, or none for the account's own. */
    amount: typed(64),
  }),
  /** A balance check taken off its day: its tombstone. */
  'balanceCheck.remove': z.strictObject({ id: z.uuid() }),
  /**
   * A check's start made to meet it, given the figures the window showed it with: refused if
   * either changed.
   */
  'balanceCheck.meet': z.strictObject({ id: z.uuid(), amount: typed(64), held: typed(64) }),
}

/**
 * One posting as a row's details read it: what it moved, and the account or category it
 * touched.
 */
export type ListedLeg = {
  /** Signed: below zero is money leaving that account. */
  amount: string
  currency: string
  /** Its account's or category's whole path; null when that account isn't here yet. */
  path: string | null
}

/** Where a transaction came from, as its details say it. */
export type ListedOrigin = {
  source: OriginSource
  /** UTC ms. */
  at: number
  /** Whether this ledger's own device made it, rather than another computer's copy. */
  here: boolean
  /** The bank's file, for an import; null otherwise. */
  file: string | null
  /** Its line in that file, for an import; null otherwise. */
  line: number | null
}

/** A bank row joined into a transaction from an import still in: its account, and its day. */
export type ListedJoin = {
  /** The whole path of the account the row's import was read into. */
  path: string
  /** The day that bank's file gives the row. */
  date: string
}

/** One transaction as the list shows it. */
export type ListedTransaction = {
  id: string
  date: string
  description: string
  /**
   * What it is: a spend, a converted spend, an exchange, a transfer, income, a starting balance,
   * or other.
   */
  shape: ShapeName
  /** What it moved: the sum of its positive postings in each currency, by currency code. */
  amounts: Money[]
  /** The one amount it was written in, the yen of a converted spend too; null when it has none. */
  simple: Money | null
  /**
   * What paid for it in another currency: a card's CAD for a yen dinner, or the CAD an exchange
   * sent.
   */
  charged?: Money
  /** What a start in another currency cost, in the home currency: only on a start given one. */
  cost?: Money
  /**
   * For a spend, transfer or income, the name of the account of mine or income source it came out
   * of, without its root; for a starting balance, the card or loan it put what I owe on.
   */
  from: string | null
  /**
   * For a spend or transfer, the name of the category or account it went to; for income, the
   * account of mine it went to. Without its root: what an edit can change.
   */
  to: string | null
  /** `from` and `to` as whole paths, root and all, for their tags. */
  fromPath: string | null
  toPath: string | null
  /** Each posting, in order: how a spend paid from more than one account says so. */
  legs: ListedLeg[]
  /** Where it came from: by hand, an import, or the app; when; and on which computer. */
  origin: ListedOrigin
  /** Each bank row joined into it from an import still in, by path; left out when none. */
  joined?: ListedJoin[]
}

/** A day of the ledger's list, and how many rows it has. */
export type ListedDay = { date: string; count: number }

/** A balance check on a day, and whether the ledger agrees: worked out each time it is read. */
export type ListedCheck = {
  id: string
  /** Its account's id: what a change writes the check on again. */
  accountId: string
  date: string
  /** Its account's whole path, root and all, for its tag. */
  path: string
  /** What the statement says the account held at the end of the day, in the ledger's sign. */
  amount: string
  currency: string
  /** What the account's own postings in `currency`, dated on or before the day, add up to. */
  held: string
  /** How far apart the two are, above zero; null when they agree. */
  off: string | null
}

/**
 * A start before and after it was moved to meet a check. Amounts are in the ledger's sign, as a
 * check's are.
 */
export type MetStart = {
  /** The check's account's whole path, root and all. */
  path: string
  currency: string
  /** The start as it was. */
  before: { amount: string; date: string }
  /** As it is now; null when it came to zero and was removed. */
  after: { amount: string; date: string } | null
}

/**
 * What a day came to, money in less money out per currency, and the balance checks on it. A move
 * between my accounts is neither in nor out.
 */
export type DayNet = { date: string; net: Money[]; checks: ListedCheck[] }

export interface SpendValues {
  'spend.write': { id: string }
  /** Null before there's an account to assume: the first spend makes the wallet. */
  'spend.assumedFrom': { id: string | null }
  'spend.edit': { id: string }
  /** Each edit in the order sent: saved, or refused and why. */
  'spend.remove': { id: string }
  /** `total` is every live row, so a list's scrollbar is the whole list's. */
  /** With the net of each day it has a row of: the whole day's, not only its rows here. */
  'transaction.page': { total: number; from: number; rows: ListedTransaction[]; nets: DayNet[] }
  /** Newest day first. */
  'transaction.days': ListedDay[]
  /** Counting from 0; null when it isn't live. */
  'transaction.position': { at: number | null }
  'transaction.get': ListedTransaction[]
  'balanceCheck.write': ListedCheck
  'balanceCheck.remove': { id: string }
  /** Null when the check passed already: nothing was written. */
  'balanceCheck.meet': { met: MetStart | null }
}

/** What an undo step of a spend or a balance check is called. */
export type SpendStep =
  | { action: 'write'; description: string }
  | { action: 'edit'; description: string }
  | { action: 'remove'; description: string }
  | { action: 'checkBalance'; name: string; date: string }
  | { action: 'removeCheck'; name: string; date: string }
  | { action: 'meetCheck'; name: string; date: string }
