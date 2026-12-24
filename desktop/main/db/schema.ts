import { ACCOUNT_KINDS } from '@have-fish/core/account-kind'
import {
  IMPORT_STATES,
  type LedgerDocument,
  type OriginSource,
  SETTING_NAMES,
} from '@have-fish/core/documents'
import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

// A column takes its name from its key, so the SQL names match the TypeScript ones.

/** What the file knows about itself: one row, written when the ledger is new. */
export const meta = sqliteTable(
  'meta',
  {
    id: integer().primaryKey(),
    /** Names this ledger. Minted once and never changed, even in a copy. */
    ledgerId: text().notNull(),
    /** The `deviceId` of every version this file issues. A copy on another machine gets a new one. */
    deviceId: text().notNull(),
    /** The install that minted `deviceId`. */
    installId: text().notNull(),
    /** The clock's last state. */
    clockWallMs: integer().notNull(),
    clockCounter: integer().notNull(),
    /** UTC ms. */
    createdAt: integer().notNull(),
  },
  (t) => [
    check('meta_one_row', sql`${t.id} = 1`),
    check(
      'meta_ledger_id',
      sql`length(${t.ledgerId}) = 32 AND ${t.ledgerId} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      'meta_device_id',
      sql`length(${t.deviceId}) = 16 AND ${t.deviceId} NOT GLOB '*[^0-9a-f]*'`,
    ),
  ],
)

/**
 * One row per account document. `deletedAt` set means a tombstone: the row stays, with its
 * version, so an older edit that arrives late can't bring the account back.
 */
export const accounts = sqliteTable(
  'accounts',
  {
    id: text().primaryKey(),
    path: text().notNull(),
    /** `path` lowercased, for lookups. Not unique: two devices can each make `assets:cash`. */
    pathKey: text().notNull(),
    /** `enum` types the column only. No CHECK: the list grows, and each change would rebuild the table. */
    kind: text({ enum: ACCOUNT_KINDS }).notNull(),
    /** The one currency its postings carry, or null for any. */
    currency: text(),
    /** UTC ms. */
    deletedAt: integer(),
    /** The version's text form, which sorts in version order. */
    version: text().notNull(),
    /** The document's `origin`, flattened so one import is a plain query. */
    originSource: text().$type<OriginSource>().notNull(),
    /** UTC ms. */
    originCreatedAt: integer().notNull(),
    originDeviceId: text().notNull(),
    /** Always null: nothing imports accounts. Kept so both tables read alike. */
    originFile: text(),
    originLine: integer(),
    originText: text(),
    /** The import's id when `originSource` is `import`; null in the other tables. */
    originImportId: text(),
  },
  (t) => [index('accounts_path_key').on(t.pathKey)],
)

/** One row per transaction document. A tombstone keeps its row and has no postings. */
export const transactions = sqliteTable(
  'transactions',
  {
    id: text().primaryKey(),
    /** `YYYY-MM-DD`. */
    date: text().notNull(),
    description: text().notNull(),
    /** The document's `ruleId`: the rule that filled its category in, or null. */
    ruleId: text(),
    /** UTC ms. */
    deletedAt: integer(),
    /** The version's text form, which sorts in version order. */
    version: text().notNull(),
    /** The document's `origin`, flattened so one import is a plain query. */
    originSource: text().$type<OriginSource>().notNull(),
    /** UTC ms. */
    originCreatedAt: integer().notNull(),
    originDeviceId: text().notNull(),
    /** Null unless `originSource` is `import`. */
    originFile: text(),
    originLine: integer(),
    originText: text(),
    /** The import's id when `originSource` is `import`; null in the other tables. */
    originImportId: text(),
    /** The document's `joinedInto`, or null: the transfer a deleted row is part of. */
    joinedInto: text(),
  },
  (t) => [
    index('transactions_date').on(t.date),
    // The ledger's list in its order, read backwards, live rows only: a page skips along it.
    // `deletedAt` last makes it cover a count, which SQLite won't infer from the WHERE.
    index('transactions_listed')
      .on(t.date, t.originCreatedAt, t.version, t.id, t.deletedAt)
      .where(sql`${t.deletedAt} IS NULL`),
    // A transfer's joined rows, found from it: only rows that name one are in the index.
    index('transactions_joined_into').on(t.joinedInto).where(sql`${t.joinedInto} IS NOT NULL`),
  ],
)

/**
 * One row per rate document: one per day, pair and source, its id derived from them. A tombstone
 * keeps its row, as an account's does.
 */
export const rates = sqliteTable(
  'rates',
  {
    id: text().primaryKey(),
    /** `YYYY-MM-DD`. */
    date: text().notNull(),
    /** The document's `from` and `to`, which are SQL words. */
    fromCurrency: text().notNull(),
    toCurrency: text().notNull(),
    /** The decimal text as the document holds it, never a number. */
    rate: text().notNull(),
    /** `YYYY-MM-DD` when fetched, null when typed. */
    published: text(),
    /** UTC ms. */
    deletedAt: integer(),
    /** The version's text form, which sorts in version order. */
    version: text().notNull(),
    /** The document's `origin`, flattened as the other tables have it. */
    originSource: text().$type<OriginSource>().notNull(),
    /** UTC ms. */
    originCreatedAt: integer().notNull(),
    originDeviceId: text().notNull(),
    /** Always null: nothing imports a rate. */
    originFile: text(),
    originLine: integer(),
    originText: text(),
    /** The import's id when `originSource` is `import`; null in the other tables. */
    originImportId: text(),
  },
  (t) => [index('rates_date').on(t.date)],
)

/**
 * One row per setting document: one per name, its id derived from it. A tombstone keeps its row,
 * as an account's does.
 */
export const settings = sqliteTable('settings', {
  id: text().primaryKey(),
  /** One of `SETTING_NAMES`, and what the id derives from. */
  name: text({ enum: SETTING_NAMES }).notNull(),
  /** What was chosen: a home currency's code. Never null: clearing is a tombstone. */
  chosen: text().notNull(),
  /** UTC ms. */
  deletedAt: integer(),
  /** The version's text form, which sorts in version order. */
  version: text().notNull(),
  /** The document's `origin`, flattened as the other tables have it. */
  originSource: text().$type<OriginSource>().notNull(),
  /** UTC ms. */
  originCreatedAt: integer().notNull(),
  originDeviceId: text().notNull(),
  /** Always null: nothing imports a setting. */
  originFile: text(),
  originLine: integer(),
  originText: text(),
  /** The import's id when `originSource` is `import`; null in the other tables. */
  originImportId: text(),
})

/** One row per import document. A tombstone keeps its row, as an account's does. */
export const imports = sqliteTable('imports', {
  id: text().primaryKey(),
  /** The file's name as picked, not its path. */
  file: text().notNull(),
  /** SHA-256 of the file's bytes, in lowercase hex. */
  hash: text().notNull(),
  /** No foreign key: under sync, an import can arrive before its account. */
  accountId: text().notNull(),
  /** The bank format it was read with, or null when its columns were mapped by hand. */
  formatId: text(),
  /** The document's `from` and `to`, which are SQL words. */
  fromDate: text().notNull(),
  toDate: text().notNull(),
  /** Rows written, and rows skipped as imported before. Never progress. */
  written: integer().notNull(),
  skipped: integer().notNull(),
  /** Still being sorted, or marked finished. No CHECK, as an account's kind. */
  state: text({ enum: IMPORT_STATES }).notNull(),
  /** UTC ms. */
  deletedAt: integer(),
  /** The version's text form, which sorts in version order. */
  version: text().notNull(),
  /** The document's `origin`, flattened as the other tables have it. */
  originSource: text().$type<OriginSource>().notNull(),
  /** UTC ms. */
  originCreatedAt: integer().notNull(),
  originDeviceId: text().notNull(),
  /** Always null: nothing imports an import. */
  originFile: text(),
  originLine: integer(),
  originText: text(),
  /** The import's id when `originSource` is `import`; null in the other tables. */
  originImportId: text(),
})

/** One row per bank format document. A tombstone keeps its row, as an account's does. */
export const bankFormats = sqliteTable('bankFormats', {
  id: text().primaryKey(),
  /** No foreign key: under sync, a format can arrive before its account. */
  accountId: text().notNull(),
  /** The header row and the layouts, as JSON text, so a new layout needs no migration. */
  header: text().notNull(),
  date: text().notNull(),
  amount: text().notNull(),
  /** The column names as their header writes them. */
  description: text().notNull(),
  currency: text(),
  /** UTC ms. */
  deletedAt: integer(),
  /** The version's text form, which sorts in version order. */
  version: text().notNull(),
  /** The document's `origin`, flattened as the other tables have it. */
  originSource: text().$type<OriginSource>().notNull(),
  /** UTC ms. */
  originCreatedAt: integer().notNull(),
  originDeviceId: text().notNull(),
  /** Always null: nothing imports a bank format. */
  originFile: text(),
  originLine: integer(),
  originText: text(),
  /** The import's id when `originSource` is `import`; null in the other tables. */
  originImportId: text(),
  /** The status, paid and fee layouts as JSON text, or null for none. */
  status: text(),
  paid: text(),
  fee: text(),
  /** Each other currency's account, as JSON text. */
  byCurrency: text().notNull().default('[]'),
})

/**
 * One row per balance check: one per account, day and currency, its id derived from them.
 * A tombstone keeps its row.
 */
export const balanceChecks = sqliteTable('balanceChecks', {
  id: text().primaryKey(),
  /** No foreign key: under sync, a check can arrive before its account. */
  accountId: text().notNull(),
  /** `YYYY-MM-DD`. */
  date: text().notNull(),
  /** What the account's own postings add up to, as the document holds it. */
  amount: text().notNull(),
  currency: text().notNull(),
  /** UTC ms. */
  deletedAt: integer(),
  /** The version's text form, which sorts in version order. */
  version: text().notNull(),
  /** The document's `origin`, flattened as the other tables have it. */
  originSource: text().$type<OriginSource>().notNull(),
  /** UTC ms. */
  originCreatedAt: integer().notNull(),
  originDeviceId: text().notNull(),
  /** Always null: nothing imports a check. */
  originFile: text(),
  originLine: integer(),
  originText: text(),
  /** The import's id when `originSource` is `import`; null in the other tables. */
  originImportId: text(),
})

/** A transaction's postings, kept in the document's order by `position`. */
export const postings = sqliteTable(
  'postings',
  {
    transactionId: text()
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    /** The posting's index in the document's `postings`. */
    position: integer().notNull(),
    /** No foreign key: under sync, a transaction can arrive before its account. */
    accountId: text().notNull(),
    amountCents: integer().notNull(),
    currency: text().notNull(),
    /** The posting's own day, `YYYY-MM-DD`, or null on its transaction's day. */
    date: text(),
  },
  (t) => [
    primaryKey({ columns: [t.transactionId, t.position] }),
    // Covers the balances query whole, in its order; and an account's postings, by its prefix.
    index('postings_account_balance').on(t.accountId, t.currency, t.amountCents),
    // An account's transactions in order: counts how many it's in with no sort, and finds
    // the starting balances from `equity:opening`.
    index('postings_account_transaction').on(t.accountId, t.transactionId),
    // Postings with a day of their own, by account and currency: what a balance check corrects.
    index('postings_dated').on(t.accountId, t.currency, t.date).where(sql`${t.date} IS NOT NULL`),
    // SQLite stores any value in any column, and a text amount would sum as a float.
    check('postings_amount_cents_integer', sql`typeof(${t.amountCents}) = 'integer'`),
  ],
)

/**
 * What this device has written that sync hasn't sent: one row per document, holding its latest
 * local version. Written in the same SQLite transaction as the document.
 */
export const outbox = sqliteTable(
  'outbox',
  {
    /** Random, and new on every write. Sync acknowledges by it, so an edit made mid-push stays. */
    rowId: text().primaryKey(),
    docType: text().$type<LedgerDocument['type']>().notNull(),
    docId: text().notNull(),
    /** The version's text form, which sorts in version order. */
    version: text().notNull(),
    /** `{ doc, version }` as JSON, which `readVersioned` reads: what sync seals and sends. */
    body: text().notNull(),
  },
  (t) => [uniqueIndex('outbox_doc').on(t.docType, t.docId)],
)
