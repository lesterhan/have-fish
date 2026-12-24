// Each import, newest first, with how many of its rows are left to sort, counted each time.

import { nameOf } from '@have-fish/core/account-path'
import type { ImportDoc } from '@have-fish/core/documents'
import { UNSORTED, UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import type Database from 'better-sqlite3'
import type { ListedImport } from '../../../shared/commands'
import { perConnection } from '../../db/prepared'

type ImportRow = {
  id: string
  file: string
  path: string | null
  fromDate: string
  toDate: string
  state: ImportDoc['state']
}

type CountRow = { importId: string; left: number }
type PathKeys = { unsorted: string; income: string }

const PATHS: PathKeys = {
  unsorted: UNSORTED.path.toLowerCase(),
  income: UNSORTED_INCOME.path.toLowerCase(),
}

const statements = perConnection((_, db) => ({
  imports: db.prepare<[], ImportRow>(
    `SELECT i.id, i.file, a.path, i.fromDate, i.toDate, i.state
      FROM imports AS i LEFT JOIN accounts AS a ON a.id = i.accountId
      WHERE i.deletedAt IS NULL
      ORDER BY i.originCreatedAt DESC, i.version DESC`,
  ),
  counts: db.prepare<PathKeys, CountRow>(
    `SELECT t.originImportId AS importId, count(DISTINCT t.id) AS left
      FROM accounts AS a CROSS JOIN postings AS p CROSS JOIN transactions AS t
      WHERE a.pathKey IN (:unsorted, :income)
        AND p.accountId = a.id AND t.id = p.transactionId
        AND t.originImportId IS NOT NULL
      GROUP BY t.originImportId`,
  ),
  rows: db
    .prepare<PathKeys & { importId: string }, string>(
      `SELECT t.id FROM accounts AS a CROSS JOIN postings AS p CROSS JOIN transactions AS t
        WHERE a.pathKey IN (:unsorted, :income)
          AND p.accountId = a.id AND t.id = p.transactionId
          AND t.deletedAt IS NULL AND t.originImportId = :importId
        GROUP BY t.id
        ORDER BY t.date DESC, t.originCreatedAt DESC, t.version DESC, t.id DESC`,
    )
    .pluck(),
}))

/** Every live import, newest written first, with how many of its rows are left to sort. */
export function listImports(db: Database.Database): ListedImport[] {
  const s = statements(db)
  const counts = new Map(s.counts.all(PATHS).map((row) => [row.importId, row.left]))
  return s.imports.all().map((row) => ({
    id: row.id,
    file: row.file,
    account: row.path === null ? null : nameOf(row.path),
    from: row.fromDate,
    to: row.toDate,
    state: row.state,
    left: counts.get(row.id) ?? 0,
  }))
}

/** The ids of an import's live rows left to sort, in the ledger list's order. */
export function rowIdsLeft(db: Database.Database, importId: string): string[] {
  return statements(db).rows.all({ ...PATHS, importId })
}
