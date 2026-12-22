// Each type of document as the ledger file holds it: its rows, its local checks, and the list an
// undo of it moves. A new type is one entry here, beside its entry in core's `DOCUMENT_TYPES`.

import type {
  BankFormatDoc,
  DocumentOf,
  DocumentTypeName,
  ImportDoc,
  LedgerDocument,
  RateDoc,
  SettingDoc,
  TransactionDoc,
} from '@have-fish/core/documents'
import type { Failure } from '@have-fish/core/outcome'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { eq, getTableName, sql } from 'drizzle-orm'
import type { Moved } from '../../shared/commands'
import { excludedRow, perConnection, placeholderRow } from '../db/prepared'
import {
  accounts,
  bankFormats,
  imports,
  postings,
  rates,
  settings,
  transactions,
} from '../db/schema'
import {
  checkAccounts,
  checkFormatAccount,
  checkPostedAccounts,
  getAccount,
} from './account-checks'
import type { Refusal } from './apply'
import { rateId } from './rate-id'
import {
  accountRows,
  bankFormatOf,
  bankFormatRows,
  importOf,
  importRows,
  rateOf,
  rateRows,
  settingOf,
  settingRows,
  transactionOf,
  transactionRows,
} from './rows'
import { settingId } from './setting-id'

/** One document a local batch wrote, where it was in the batch, and what it replaced. */
export type WrittenItem<D extends LedgerDocument> = { at: number; doc: D; previous: D | null }

export type StoredType<D extends LedgerDocument> = {
  /** Writes its rows. `putDocument` wraps it in one transaction, so it opens none itself. */
  put(db: Database.Database, v: Versioned<D>): void
  /** The document stored under `id`, tombstones included, or null. */
  get(db: Database.Database, id: string): Versioned<D> | null
  /** A local write's check, before it's stored. */
  checkEach(db: Database.Database, doc: D): Failure | null
  /** Run once after a local batch, over the items of this type it wrote. */
  checkBatch(db: Database.Database, written: WrittenItem<D>[]): Refusal | null
  /** The list an undo or redo of it moves; null for a type no list shows. */
  shows: keyof Moved | null
  /** Its table in the file, whose versions the ledger check reads. */
  table: string
}

const statements = perConnection((orm) => ({
  putAccount: orm
    .insert(accounts)
    .values(placeholderRow(accounts))
    .onConflictDoUpdate({ target: accounts.id, set: excludedRow(accounts) })
    .prepare(),
  putTransaction: orm
    .insert(transactions)
    .values(placeholderRow(transactions))
    .onConflictDoUpdate({ target: transactions.id, set: excludedRow(transactions) })
    .prepare(),
  deletePostings: orm
    .delete(postings)
    .where(eq(postings.transactionId, sql.placeholder('transactionId')))
    .prepare(),
  insertPosting: orm.insert(postings).values(placeholderRow(postings)).prepare(),
  putRate: orm
    .insert(rates)
    .values(placeholderRow(rates))
    .onConflictDoUpdate({ target: rates.id, set: excludedRow(rates) })
    .prepare(),
  putSetting: orm
    .insert(settings)
    .values(placeholderRow(settings))
    .onConflictDoUpdate({ target: settings.id, set: excludedRow(settings) })
    .prepare(),
  putImport: orm
    .insert(imports)
    .values(placeholderRow(imports))
    .onConflictDoUpdate({ target: imports.id, set: excludedRow(imports) })
    .prepare(),
  putBankFormat: orm
    .insert(bankFormats)
    .values(placeholderRow(bankFormats))
    .onConflictDoUpdate({ target: bankFormats.id, set: excludedRow(bankFormats) })
    .prepare(),
  transaction: orm
    .select()
    .from(transactions)
    .where(eq(transactions.id, sql.placeholder('id')))
    .prepare(),
  rate: orm
    .select()
    .from(rates)
    .where(eq(rates.id, sql.placeholder('id')))
    .prepare(),
  setting: orm
    .select()
    .from(settings)
    .where(eq(settings.id, sql.placeholder('id')))
    .prepare(),
  importById: orm
    .select()
    .from(imports)
    .where(eq(imports.id, sql.placeholder('id')))
    .prepare(),
  bankFormat: orm
    .select()
    .from(bankFormats)
    .where(eq(bankFormats.id, sql.placeholder('id')))
    .prepare(),
  postingsOf: orm
    .select()
    .from(postings)
    .where(eq(postings.transactionId, sql.placeholder('transactionId')))
    .prepare(),
}))

export const STORED_TYPES: { [T in DocumentTypeName]: StoredType<DocumentOf<T>> } = {
  account: {
    put: (db, v) => statements(db).putAccount.run(accountRows(v).account),
    get: getAccount,
    checkEach: () => null,
    checkBatch: checkAccounts,
    shows: 'accounts',
    table: getTableName(accounts),
  },
  transaction: {
    put: putTransaction,
    get: getTransaction,
    checkEach: checkPostedAccounts,
    checkBatch: () => null,
    shows: 'spends',
    table: getTableName(transactions),
  },
  rate: {
    put: (db, v) => statements(db).putRate.run(rateRows(v).rate),
    get: getRate,
    checkEach: checkRateId,
    checkBatch: () => null,
    shows: null,
    table: getTableName(rates),
  },
  setting: {
    put: (db, v) => statements(db).putSetting.run(settingRows(v).setting),
    get: getSetting,
    checkEach: checkSettingId,
    checkBatch: () => null,
    shows: null,
    table: getTableName(settings),
  },
  import: {
    put: (db, v) => statements(db).putImport.run(importRows(v).import),
    get: getImport,
    checkEach: () => null,
    checkBatch: () => null,
    shows: null,
    table: getTableName(imports),
  },
  bankFormat: {
    put: (db, v) => statements(db).putBankFormat.run(bankFormatRows(v).bankFormat),
    get: getBankFormat,
    checkEach: checkFormatAccount,
    checkBatch: () => null,
    shows: null,
    table: getTableName(bankFormats),
  },
}

function getRate(db: Database.Database, id: string): Versioned<RateDoc> | null {
  const rate = statements(db).rate.get({ id })
  return rate === undefined ? null : rateOf(rate)
}

function getSetting(db: Database.Database, id: string): Versioned<SettingDoc> | null {
  const setting = statements(db).setting.get({ id })
  return setting === undefined ? null : settingOf(setting)
}

function getImport(db: Database.Database, id: string): Versioned<ImportDoc> | null {
  const imp = statements(db).importById.get({ id })
  return imp === undefined ? null : importOf(imp)
}

function getBankFormat(db: Database.Database, id: string): Versioned<BankFormatDoc> | null {
  const row = statements(db).bankFormat.get({ id })
  return row === undefined ? null : bankFormatOf(row)
}

/** A local rate's id is the one its source, day and pair derive. */
function checkRateId(_db: Database.Database, doc: RateDoc): Failure | null {
  return doc.id === rateId(doc) ? null : { code: 'RATE_ID_MISMATCH', details: { id: doc.id } }
}

/** A local setting's id is the one its name derives. */
function checkSettingId(_db: Database.Database, doc: SettingDoc): Failure | null {
  return doc.id === settingId(doc.name)
    ? null
    : { code: 'SETTING_ID_MISMATCH', details: { id: doc.id } }
}

/** Its root row and postings, inside `putDocument`'s transaction. */
function putTransaction(db: Database.Database, v: Versioned<TransactionDoc>): void {
  const s = statements(db)
  const rows = transactionRows(v)
  s.putTransaction.run(rows.transaction)
  s.deletePostings.run({ transactionId: v.doc.id })
  for (const posting of rows.postings) s.insertPosting.run(posting)
}

function getTransaction(db: Database.Database, id: string): Versioned<TransactionDoc> | null {
  const s = statements(db)
  const transaction = s.transaction.get({ id })
  if (transaction === undefined) return null
  // In any order: `transactionOf` sorts them by position.
  return transactionOf(transaction, s.postingsOf.all({ transactionId: id }))
}
