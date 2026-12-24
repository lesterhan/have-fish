// A transaction's local rules beyond its accounts: when a row may take another origin, and the
// transfer a deleted row says it is part of.

import type { ImportDoc, LedgerDocument, TransactionDoc } from '@have-fish/core/documents'
import { compareVersions } from '@have-fish/core/version'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { eq, sql } from 'drizzle-orm'
import { perConnection } from '../db/prepared'
import { imports } from '../db/schema'
import { importOf } from './rows'

const statements = perConnection((orm) => ({
  importById: orm
    .select()
    .from(imports)
    .where(eq(imports.id, sql.placeholder('id')))
    .prepare(),
}))

function getImport(db: Database.Database, id: string): Versioned<ImportDoc> | null {
  const imp = statements(db).importById.get({ id })
  return imp === undefined ? null : importOf(imp)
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
