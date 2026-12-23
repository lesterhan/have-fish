// Removing an import: every import document its file wrote at once, and their live rows, as one
// undo step, once the rows sorted or renamed since are counted.

import { isAddable } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import {
  type AccountDoc,
  DOCUMENT_TYPES,
  type ImportDoc,
  type TransactionDoc,
} from '@have-fish/core/documents'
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

const byName = new Intl.Collator('en', { sensitivity: 'accent' })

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

/** Sorted or renamed: not the words the import wrote, or a posting on a category or source. */
function sortedOrRenamed(row: TransactionDoc, accountOf: (id: string) => AccountDoc): boolean {
  if (row.origin.source !== 'import') return false
  const accounts = row.postings.map((posting) => accountOf(posting.accountId))
  const isFee = accounts.some((account) => account.path === FEES.path)
  const words = isFee ? copy.imports.feeFor(row.origin.text) : row.origin.text
  if (row.description !== words) return true
  return accounts.some((account) => !isAddable(account.kind) && !OWN_PATHS.has(account.path))
}

function accountNames(
  rows: readonly { doc: TransactionDoc }[],
  newestFirst: readonly { doc: ImportDoc }[],
  accountOf: (id: string) => AccountDoc,
): string[] {
  const posted = new Set<string>()
  for (const { doc } of rows) {
    for (const posting of doc.postings) {
      if (isAddable(accountOf(posting.accountId).kind)) posted.add(posting.accountId)
    }
  }
  const names: string[] = []
  const add = (id: string) => {
    if (!posted.delete(id)) return
    names.push(nameOf(accountOf(id).path))
  }
  for (const { doc } of newestFirst) add(doc.accountId)
  const rest = [...posted]
    .map((id) => ({ id, name: nameOf(accountOf(id).path) }))
    .sort((a, b) => byName.compare(a.name, b.name) || (a.id < b.id ? -1 : 1))
  for (const { name } of rest) names.push(name)
  return names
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
  const pressedDoc = pressed.doc
  const key: GroupKey = {
    hash: pressedDoc.hash,
    createdAt: pressedDoc.origin.createdAt,
    deviceId: pressedDoc.origin.deviceId,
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
  const oldestFirst = newestFirst.toReversed()
  const accounts = accountNames(rows, newestFirst, accountOf)

  const changed = rows.filter(({ doc }) => sortedOrRenamed(doc, accountOf)).length
  if (changed > 0 && changed !== input.changed) {
    return failure('IMPORT_ROWS_CHANGED', { changed, accounts })
  }

  const now = ctx.now()
  const rowsOldest = [...rows].sort((a, b) => compareVersions(a.version, b.version))
  const docs = [
    ...rowsOldest.map(({ doc }) => DOCUMENT_TYPES.transaction.tombstone(doc, now)),
    ...oldestFirst.map(({ doc }) => DOCUMENT_TYPES.import.tombstone(doc, now)),
  ]
  const { applied, changes } = applyKeeping(ctx, docs, now, docs)
  record(ctx, { action: 'removeImport', file: pressedDoc.file }, changes, {
    spends: [],
    accounts: [],
  })
  return outcomeOf(applied, {
    ids: newestFirst.map(({ doc }) => doc.id),
    rows: rows.length,
    accounts,
  })
}
