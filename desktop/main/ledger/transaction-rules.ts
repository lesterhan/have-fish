// A transaction's local rules beyond its accounts: when a row may take another origin, the
// transfer a deleted row says it is part of, what joining one into it writes, the days its row
// may carry and the order of its candidates, read by the ledger's checks, by an edit and by an
// import. It holds getImport and getTransaction too, which its rules read and STORED_TYPES
// imports, so the two files don't import each other at run time.

import { isAddable } from '@have-fish/core/account-kind'
import { addDays } from '@have-fish/core/calendar-date'
import type { ImportDoc, LedgerDocument, TransactionDoc } from '@have-fish/core/documents'
import { compareVersions } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { perConnection } from '../db/prepared'
import { imports, postings, transactions } from '../db/schema'
import { getAccount } from './account-checks'
import type { Refusal } from './apply'
import type { WrittenItem } from './document-types'
import { importOf, transactionOf } from './rows'

const statements = perConnection((orm) => ({
  importById: orm
    .select()
    .from(imports)
    .where(eq(imports.id, sql.placeholder('id')))
    .prepare(),
  transaction: orm
    .select()
    .from(transactions)
    .where(eq(transactions.id, sql.placeholder('id')))
    .prepare(),
  postingsOf: orm
    .select()
    .from(postings)
    .where(eq(postings.transactionId, sql.placeholder('transactionId')))
    .prepare(),
  liveTarget: orm
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.id, sql.placeholder('id')), isNull(transactions.deletedAt)))
    .prepare(),
  joinedTo: orm
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.joinedInto, sql.placeholder('id')))
    .orderBy(transactions.id)
    .prepare(),
}))

export function getImport(db: Database.Database, id: string): Versioned<ImportDoc> | null {
  const imp = statements(db).importById.get({ id })
  return imp === undefined ? null : importOf(imp)
}

export function getTransaction(
  db: Database.Database,
  id: string,
): Versioned<TransactionDoc> | null {
  const s = statements(db)
  const row = s.transaction.get({ id })
  if (row === undefined) return null
  // In any order: `transactionOf` sorts them by position.
  return transactionOf(row, s.postingsOf.all({ transactionId: id }))
}

/**
 * The days a row of a transfer could carry: from the day before it left to seven after, for a
 * row in; from seven days before it arrived to the day after, for a row out.
 */
export function spanOf(onCents: number, date: string): { from: string; to: string } {
  return onCents > 0
    ? { from: addDays(date, -1), to: addDays(date, 7) }
    : { from: addDays(date, -7), to: addDays(date, 1) }
}

/**
 * Orders candidates a transfer could be, as an import asks and a sort lists them: one with the
 * transfer on the row's side of the day first (left on or before a row in, arrived on or after a
 * row out), then the nearest, then by id.
 */
export function matchOrder<T>(
  onCents: number,
  rowDate: (item: T) => string,
  otherDate: (item: T) => string,
  idOf: (item: T) => string,
): (a: T, b: T) => number {
  const side = (item: T) => {
    const row = rowDate(item)
    const other = otherDate(item)
    return onCents > 0 ? (other <= row ? 0 : 1) : other >= row ? 0 : 1
  }
  const gap = (item: T) => Math.abs(Date.parse(otherDate(item)) - Date.parse(rowDate(item)))
  return (a, b) => {
    if (side(a) !== side(b)) return side(a) - side(b)
    if (gap(a) !== gap(b)) return gap(a) - gap(b)
    return idOf(a) < idOf(b) ? -1 : 1
  }
}

/** The import that wrote a row, taken out or not; null for a row no held import wrote. */
export function joinedImportOf(db: Database.Database, row: TransactionDoc): ImportDoc | null {
  if (row.origin.source !== 'import') return null
  return getImport(db, row.origin.importId)?.doc ?? null
}

/** A row deleted in the same moment as its import, and part of no transfer: taken out with it. */
export function wentWithImport(doc: TransactionDoc, imp: ImportDoc | null): boolean {
  return (
    doc.deletedAt !== null &&
    doc.joinedInto === undefined &&
    doc.origin.source === 'import' &&
    imp !== null &&
    imp.id === doc.origin.importId &&
    imp.deletedAt === doc.deletedAt
  )
}

/** Live, or deleted and naming a transaction the store holds live. */
export function livesIn(db: Database.Database, doc: TransactionDoc): boolean {
  if (doc.deletedAt === null) return true
  const target = doc.joinedInto
  if (target === undefined) return false
  return statements(db).liveTarget.get({ id: target }) !== undefined
}

/**
 * Whether a row of `account`'s bank may be joined into `transfer`: every posting is on an account
 * of mine, and one is on `account`.
 */
export function joinsThrough(
  db: Database.Database,
  transfer: TransactionDoc,
  account: string,
): boolean {
  let through = false
  for (const posting of transfer.postings) {
    const found = getAccount(db, posting.accountId)
    if (found === null || !isAddable(found.doc.kind)) return false
    if (posting.accountId === account) through = true
  }
  return through
}

/** The rows joined into `id`, by id: deleted bank rows that name it. */
export function joinedRowsOf(db: Database.Database, id: string): TransactionDoc[] {
  return statements(db)
    .joinedTo.all({ id })
    .flatMap(({ id: rowId }) => {
      const found = getTransaction(db, rowId)
      return found === null ? [] : [found.doc]
    })
}

/**
 * After the whole batch, each written row that names a transfer is checked against the store.
 * A target this batch deletes, or one deleted at or before the row joined it, is refused; only
 * a target an earlier write deleted after the join passes: an undo putting the row back.
 */
export function checkJoined(
  db: Database.Database,
  written: WrittenItem<TransactionDoc>[],
): Refusal | null {
  for (const { at, doc } of written) {
    const target = doc.joinedInto
    if (target === undefined) continue
    const joinedAt = doc.deletedAt
    if (joinedAt === null) continue
    const found = getTransaction(db, target)
    if (found === null) {
      return { at, code: 'TRANSACTION_NOT_FOUND', details: { id: target } }
    }
    if (found.doc.deletedAt !== null) {
      const deletedHere = written.some(({ doc: item }) => item.id === target)
      if (deletedHere || found.doc.deletedAt <= joinedAt) {
        return { at, code: 'TRANSACTION_DELETED', details: { id: target } }
      }
      continue
    }
    const imp = joinedImportOf(db, doc)
    if (imp === null || !joinsThrough(db, found.doc, imp.accountId)) {
      return { at, code: 'JOINED_NOT_TRANSFER', details: { id: target } }
    }
  }
  return null
}

/**
 * A row taken out with its import may come back under a new import, and go back on its undo.
 * The origin a row had before isn't stored, so writes nothing makes would pass: an older import
 * brought back live beside a row it never held; a row going back to any import taken out before
 * its new one was last written; and one going back with another line or words.
 * A row part of a live transfer reads as live, as one still in the ledger does.
 */
export function importedAgain(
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
  if (!livesIn(db, stored.doc)) {
    if (!livesIn(db, written) || toStored?.doc.deletedAt === null) return false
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

/** The row deleted as part of `transfer`, and `transfer` again if the row's day changes it. */
export function joinRow(
  transfer: TransactionDoc,
  accountId: string,
  row: { id: string; date: string; description: string; origin: TransactionDoc['origin'] },
  at: number,
): [TransactionDoc] | [TransactionDoc, TransactionDoc] {
  const deleted: TransactionDoc = {
    type: 'transaction',
    id: row.id,
    date: row.date,
    description: row.description,
    postings: [],
    ruleId: null,
    deletedAt: at,
    joinedInto: transfer.id,
    origin: row.origin,
  }
  const postings = transfer.postings.map((posting) => {
    if (posting.accountId !== accountId) return posting
    const { date: _date, ...rest } = posting
    return row.date === transfer.date ? rest : { ...rest, date: row.date }
  })
  if (JSON.stringify(postings) === JSON.stringify(transfer.postings)) return [deleted]
  return [deleted, { ...transfer, postings }]
}
