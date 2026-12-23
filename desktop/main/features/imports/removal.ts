// Removing an import: every import document its file wrote at once, and their live rows, as one
// undo step, once the rows sorted or renamed since are counted.

import { isAddable } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import { type AccountDoc, DOCUMENT_TYPES, type TransactionDoc } from '@have-fish/core/documents'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { CONVERSION, FEES, UNSORTED, UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { compareVersions } from '@have-fish/core/version'
import { copy } from '../../../copy'
import type { ImportRemoved, InputOf } from '../../../shared/commands'
import { outcomeOf } from '../../commands/applied'
import type { Context } from '../../context'
import { perConnection } from '../../db/prepared'
import { getDocument } from '../../ledger/store'
import { applyKeeping, record } from '../../undo/steps'

const OWN_PATHS: ReadonlySet<string> = new Set([
  UNSORTED.path,
  UNSORTED_INCOME.path,
  CONVERSION.path,
  FEES.path,
])

type GroupKey = { hash: string; createdAt: number; deviceId: string }

const statements = perConnection((_, db) => ({
  imports: db
    .prepare<GroupKey, string>(
      `SELECT id FROM imports
        WHERE hash = :hash AND originCreatedAt = :createdAt AND originDeviceId = :deviceId
          AND deletedAt IS NULL`,
    )
    .pluck(),
  rows: db
    .prepare<GroupKey, string>(
      `SELECT id FROM transactions
        WHERE deletedAt IS NULL AND originImportId IN (
          SELECT id FROM imports
            WHERE hash = :hash AND originCreatedAt = :createdAt AND originDeviceId = :deviceId
              AND deletedAt IS NULL
        )`,
    )
    .pluck(),
}))

/** Sorted or renamed: words not the bank's, or a posting on a category or source. */
function sortedOrRenamed(row: TransactionDoc, accountOf: (id: string) => AccountDoc): boolean {
  if (row.origin.source !== 'import') return false
  const words = row.description
  if (words !== row.origin.text && words !== copy.imports.feeFor(row.origin.text)) return true
  return row.postings.some((posting) => {
    const account = accountOf(posting.accountId)
    return !isAddable(account.kind) && !OWN_PATHS.has(account.path)
  })
}

/** Every import its file wrote at once, and their live rows, as tombstones in one undo step. */
export function removeImport(
  ctx: Context,
  input: InputOf<'import.remove'>,
): Outcome<ImportRemoved> {
  const db = ctx.ledger.db
  const pressed = getDocument(db, 'import', input.id)
  if (pressed === null || pressed.doc.deletedAt !== null) {
    return failure('IMPORT_NOT_FOUND', { id: input.id })
  }
  const held = pressed.doc
  const key: GroupKey = {
    hash: held.hash,
    createdAt: held.origin.createdAt,
    deviceId: held.origin.deviceId,
  }
  const statementsFor = statements(db)
  const importDocs = statementsFor.imports.all(key).map((id) => {
    const found = getDocument(db, 'import', id)
    if (found === null) throw new RangeError('an import in the file')
    return found
  })
  const rows = statementsFor.rows.all(key).map((id) => {
    const found = getDocument(db, 'transaction', id)
    if (found === null) throw new RangeError('a row in the file')
    return found
  })

  const accountsRead = new Map<string, AccountDoc>()
  const accountOf = (id: string): AccountDoc => {
    const known = accountsRead.get(id)
    if (known !== undefined) return known
    const found = getDocument(db, 'account', id)
    if (found === null) throw new RangeError('a posting without its account')
    accountsRead.set(id, found.doc)
    return found.doc
  }

  const newestFirst = [...importDocs].sort((a, b) => compareVersions(b.version, a.version))
  const oldestFirst = [...importDocs].sort((a, b) => compareVersions(a.version, b.version))

  const posted = new Set<string>()
  for (const { doc } of rows) {
    for (const posting of doc.postings) {
      if (isAddable(accountOf(posting.accountId).kind)) posted.add(posting.accountId)
    }
  }
  const names: string[] = []
  const named = new Set<string>()
  const nameLine = (id: string) => {
    if (!posted.has(id) || named.has(id)) return
    named.add(id)
    names.push(nameOf(accountOf(id).path))
  }
  for (const { doc } of newestFirst) nameLine(doc.accountId)
  const others = [...posted]
    .filter((id) => !named.has(id))
    .map((id) => ({ id, name: nameOf(accountOf(id).path) }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const { id } of others) nameLine(id)

  const changed = rows.filter(({ doc }) => sortedOrRenamed(doc, accountOf)).length
  if (changed > 0 && changed !== input.changed) {
    return failure('IMPORT_ROWS_CHANGED', { changed, accounts: names })
  }

  const now = ctx.now()
  const rowsOldest = [...rows].sort((a, b) => compareVersions(a.version, b.version))
  const docs = [
    ...rowsOldest.map(({ doc }) => DOCUMENT_TYPES.transaction.tombstone(doc, now)),
    ...oldestFirst.map(({ doc }) => DOCUMENT_TYPES.import.tombstone(doc, now)),
  ]
  const { applied, changes } = applyKeeping(ctx, docs, now, docs)
  record(ctx, { action: 'removeImport', file: held.file }, changes, { spends: [], accounts: [] })
  return outcomeOf(applied, {
    ids: newestFirst.map(({ doc }) => doc.id),
    rows: rows.length,
    accounts: names,
  })
}
