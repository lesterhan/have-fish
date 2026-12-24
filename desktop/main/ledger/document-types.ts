// Each type of document as the ledger file holds it: its rows, its local checks, and the list an
// undo of it moves. A new type is one entry here, beside its entry in core's `DOCUMENT_TYPES`.

import type {
  BalanceCheckDoc,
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
import { compareVersions } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { eq, getTableName, sql } from 'drizzle-orm'
import type { Moved } from '../../shared/commands'
import { excludedRow, perConnection, placeholderRow } from '../db/prepared'
import {
  accounts,
  balanceChecks,
  bankFormats,
  imports,
  postings,
  rates,
  settings,
  transactions,
} from '../db/schema'
import {
  accountRefusal,
  checkAccounts,
  checkFormatAccount,
  checkNewChecks,
  checkPostedAccounts,
  getAccount,
} from './account-checks'
import type { Refusal } from './apply'
import { balanceCheckId } from './balance-check-id'
import { bankFormatOf, bankFormatRows } from './bank-format-rows'
import { rateId } from './rate-id'
import {
  accountRows,
  balanceCheckOf,
  balanceCheckRows,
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
  /** A local write may give a stored one another origin: only where this says so. */
  mayTakeOrigin?(
    db: Database.Database,
    stored: Versioned<D>,
    written: D,
    batch: ReadonlyMap<string, LedgerDocument>,
  ): boolean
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
    mayTakeOrigin: importedAgain,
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
    put: (db, v) => bankFormatStatements(db).putBankFormat.run(bankFormatRows(v).bankFormat),
    get: getBankFormat,
    checkEach: checkFormatAccount,
    checkBatch: () => null,
    shows: null,
    table: getTableName(bankFormats),
  },
  balanceCheck: {
    put: putBalanceCheck,
    get: getBalanceCheck,
    checkEach: checkBalanceCheckWrite,
    checkBatch: checkNewChecks,
    shows: null,
    table: getTableName(balanceChecks),
  },
}

// Built apart, so a file stopped before its migration never prepares these statements.
const bankFormatStatements = perConnection((orm) => ({
  putBankFormat: orm
    .insert(bankFormats)
    .values(placeholderRow(bankFormats))
    .onConflictDoUpdate({ target: bankFormats.id, set: excludedRow(bankFormats) })
    .prepare(),
  bankFormat: orm
    .select()
    .from(bankFormats)
    .where(eq(bankFormats.id, sql.placeholder('id')))
    .prepare(),
}))

// Built apart, so a file stopped before its migration never prepares these statements.
const balanceCheckStatements = perConnection((orm) => ({
  putBalanceCheck: orm
    .insert(balanceChecks)
    .values(placeholderRow(balanceChecks))
    .onConflictDoUpdate({ target: balanceChecks.id, set: excludedRow(balanceChecks) })
    .prepare(),
  balanceCheck: orm
    .select()
    .from(balanceChecks)
    .where(eq(balanceChecks.id, sql.placeholder('id')))
    .prepare(),
}))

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
  const row = bankFormatStatements(db).bankFormat.get({ id })
  return row === undefined ? null : bankFormatOf(row)
}

function putBalanceCheck(db: Database.Database, v: Versioned<BalanceCheckDoc>): void {
  balanceCheckStatements(db).putBalanceCheck.run(balanceCheckRows(v).balanceCheck)
}

function getBalanceCheck(db: Database.Database, id: string): Versioned<BalanceCheckDoc> | null {
  const row = balanceCheckStatements(db).balanceCheck.get({ id })
  return row === undefined ? null : balanceCheckOf(row)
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

/**
 * A local check's id is the one its account, day and currency derive, and its account is usable.
 */
function checkBalanceCheckWrite(db: Database.Database, doc: BalanceCheckDoc): Failure | null {
  if (doc.id !== balanceCheckId(doc)) {
    return { code: 'BALANCE_CHECK_ID_MISMATCH', details: { id: doc.id } }
  }
  if (doc.deletedAt !== null) return null
  return accountRefusal(db, doc.accountId, [doc.currency])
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

/** A row deleted in the same moment as its import: taken out with it, not by hand. */
export function wentWithImport(doc: TransactionDoc, imp: ImportDoc | null): boolean {
  return (
    doc.deletedAt !== null &&
    doc.origin.source === 'import' &&
    imp !== null &&
    imp.id === doc.origin.importId &&
    imp.deletedAt === doc.deletedAt
  )
}

/**
 * A row taken out with its import may come back under a new import, and go back on its undo.
 * The origin a row had before isn't stored, so writes nothing makes would pass: an older import
 * brought back live beside a row it never held; a row going back to any import taken out before
 * its new one was last written; and one going back with another line or words.
 */
function importedAgain(
  db: Database.Database,
  stored: Versioned<TransactionDoc>,
  written: TransactionDoc,
  batch: ReadonlyMap<string, LedgerDocument>,
): boolean {
  if (stored.doc.origin.source !== 'import' || written.origin.source !== 'import') return false
  const from = stored.doc.origin.importId
  const to = written.origin.importId
  if (from === to) return false
  // Imports are stored after rows, so the store still holds both as before the batch.
  const [fromStored, toStored] = [getImport(db, from), getImport(db, to)]
  if (stored.doc.deletedAt !== null) {
    if (written.deletedAt !== null || toStored?.doc.deletedAt === null) return false
    const next = batch.get(to)
    if (next?.type !== 'import' || next.deletedAt !== null) return false
    return wentWithImport(stored.doc, fromStored?.doc ?? null)
  }
  // The nearest thing stored to the moment the row came back: an edit moves the row's version,
  // and only Ctrl+Z of this import's removal moves the import's.
  if (fromStored === null || fromStored.doc.deletedAt !== null) return false
  const next = batch.get(from)
  if (next?.type !== 'import' || next.deletedAt === null) return false
  if (toStored === null || !wentWithImport(written, toStored.doc)) return false
  return compareVersions(toStored.version, fromStored.version) < 0
}
