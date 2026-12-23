// Writes a document as rows and reads it back. It stores what it is given: choosing which
// version wins, and checking accounts, happen before this is called.

import type { DocumentOf, DocumentTypeName, LedgerDocument } from '@have-fish/core/documents'
import type { Versioned } from '@have-fish/core/versioned'
import type Database from 'better-sqlite3'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { perConnection } from '../db/prepared'
import { accounts, postings } from '../db/schema'
import { STORED_TYPES } from './document-types'

const statements = perConnection((orm, db) => ({
  liveAccountAt: orm
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.pathKey, sql.placeholder('pathKey')), isNull(accounts.deletedAt)))
    .orderBy(accounts.originCreatedAt, accounts.id)
    .limit(1)
    .prepare(),
  pendingReferences: orm
    .selectDistinct({ transactionId: postings.transactionId, accountId: postings.accountId })
    .from(postings)
    .leftJoin(accounts, eq(accounts.id, postings.accountId))
    .where(isNull(accounts.id))
    .orderBy(postings.transactionId, postings.accountId)
    .prepare(),
  heldIds: db.prepare<[string], { id: string }>(
    `SELECT id FROM transactions WHERE id IN (SELECT value FROM json_each(?))`,
  ),
  liveIds: db.prepare<[string], { id: string }>(
    `SELECT id FROM transactions WHERE deletedAt IS NULL AND id IN (SELECT value FROM json_each(?))`,
  ),
}))

/**
 * Replaces whatever the file holds under this document's id. Its rows change together, in one
 * transaction here so no type's put has to remember it; inside a caller's this is a savepoint.
 */
export function putDocument(db: Database.Database, v: Versioned<LedgerDocument>): void {
  db.transaction(() => put(v.doc.type, db, v))()
}

// Generic over the type, so indexing the table by a union type-checks.
const put = <T extends DocumentTypeName>(
  type: T,
  db: Database.Database,
  v: Versioned<DocumentOf<T>>,
) => STORED_TYPES[type].put(db, v)

/** The document stored under `id`, tombstones included, or null if there is none of `type`. */
export function getDocument<T extends DocumentTypeName>(
  db: Database.Database,
  type: T,
  id: string,
): Versioned<DocumentOf<T>> | null {
  return STORED_TYPES[type].get(db, id)
}

/** Which of `ids` the transactions table holds, tombstones included. */
export function heldIds(db: Database.Database, ids: readonly string[]): Set<string> {
  const rows = statements(db).heldIds.all(JSON.stringify(ids))
  return new Set(rows.map((row) => row.id))
}

/** Which of `ids` the transactions table holds live, tombstones left out. */
export function liveIds(db: Database.Database, ids: readonly string[]): Set<string> {
  if (ids.length === 0) return new Set()
  const rows = statements(db).liveIds.all(JSON.stringify(ids))
  return new Set(rows.map((row) => row.id))
}

/**
 * The live account at `path`, matched without regard to case. Sync can bring two; the one made
 * first wins, so every device picks the same.
 */
export function liveAccountAt(db: Database.Database, path: string): string | undefined {
  return statements(db).liveAccountAt.get({ pathKey: path.toLowerCase() })?.id
}

/**
 * Postings whose account the file doesn't hold yet: a received transaction can arrive before
 * its account. A query, never stored, so it clears itself when the account arrives.
 */
export function pendingReferences(
  db: Database.Database,
): { transactionId: string; accountId: string }[] {
  return statements(db).pendingReferences.all()
}
