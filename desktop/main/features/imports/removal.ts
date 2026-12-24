// Removing an import: every import document its file wrote at once, and their live rows, as one
// undo step, once the rows sorted or renamed since are counted. A joined transfer stays whole:
// the row of the file that stays is the transfer, on that row's own day.

import { isAddable } from '@have-fish/core/account-kind'
import { nameOf } from '@have-fish/core/account-path'
import {
  type AccountDoc,
  DOCUMENT_TYPES,
  type ImportDoc,
  type PostingDoc,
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
        WHERE (deletedAt IS NULL OR joinedInto IS NOT NULL) AND originImportId IN (
          SELECT id FROM imports
            WHERE hash = :hash AND originCreatedAt = :createdAt AND originDeviceId = :deviceId
              AND deletedAt IS NULL
        )`,
    )
    .pluck(),
  joinedTo: db
    .prepare<[string], string>(
      `SELECT id FROM transactions WHERE joinedInto IN (SELECT value FROM json_each(?))`,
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

/** The postings with `date` taken off those on `accountId`, or off every posting when null. */
function undated(postings: readonly PostingDoc[], accountId: string | null): PostingDoc[] {
  return postings.map((posting) => {
    if (posting.date === undefined || (accountId !== null && posting.accountId !== accountId)) {
      return posting
    }
    const { date, ...rest } = posting
    return rest
  })
}

/** Every import its file wrote at once, its live rows and its joined rows, in one undo step. */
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
  const liveRows = rows.filter(({ doc }) => doc.deletedAt === null)
  const joinedRows = rows.filter(({ doc }) => doc.deletedAt !== null)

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
  const accounts = accountNames(liveRows, newestFirst, accountOf)

  const changed = liveRows.filter(({ doc }) => sortedOrRenamed(doc, accountOf)).length
  if (changed > 0 && changed !== input.changed) {
    return failure('IMPORT_ROWS_CHANGED', { changed, accounts })
  }

  const now = ctx.now()
  const rowsOldest = [...liveRows].sort((a, b) => compareVersions(a.version, b.version))
  const liveRowIds = new Set(liveRows.map(({ doc }) => doc.id))
  const fileJoinedIds = new Set(joinedRows.map(({ doc }) => doc.id))
  const importedById = new Map(importDocs.map(({ doc }) => [doc.id, doc]))

  const chosen = new Map<string, TransactionDoc>()
  const joinedToDocs = statementsFor.joinedTo
    .all(JSON.stringify(liveRows.map(({ doc }) => doc.id)))
    .flatMap((id) => {
      if (fileJoinedIds.has(id)) return []
      const found = getDocument(db, 'transaction', id)?.doc
      return found === undefined ? [] : [found]
    })
  for (const doc of joinedToDocs) {
    const targetId = doc.joinedInto
    if (targetId === undefined) continue
    const seen = chosen.get(targetId)
    if (seen === undefined) {
      chosen.set(targetId, doc)
      continue
    }
    const joinedAt = doc.deletedAt ?? 0
    const seenAt = seen.deletedAt ?? 0
    if (joinedAt < seenAt || (joinedAt === seenAt && doc.id < seen.id)) chosen.set(targetId, doc)
  }

  const broughtBack = liveRows.flatMap(({ doc: live }) => {
    const stored = chosen.get(live.id)
    if (stored === undefined) return []
    const row = { ...stored }
    delete row.joinedInto
    return [
      {
        ...row,
        postings: undated(live.postings, null),
        deletedAt: null,
      },
    ]
  })

  const joinedTombstones: TransactionDoc[] = []
  const targets = new Map<string, TransactionDoc>()
  for (const { doc } of joinedRows) {
    const targetId = doc.joinedInto
    if (targetId === undefined) continue
    const found = getDocument(db, 'transaction', targetId)
    const target = found?.doc ?? null
    const amongLiveRows = liveRowIds.has(targetId)
    if ((target === null || target.deletedAt !== null) && !amongLiveRows) continue
    joinedTombstones.push(DOCUMENT_TYPES.transaction.tombstone(doc, now))
    if (target === null || target.deletedAt !== null || amongLiveRows) continue
    if (targets.has(targetId) || doc.origin.source !== 'import') continue
    const imp = importedById.get(doc.origin.importId)
    if (imp === undefined) continue
    const lost = target.postings.some(
      (posting) => posting.date !== undefined && posting.accountId === imp.accountId,
    )
    if (!lost) continue
    targets.set(targetId, { ...target, postings: undated(target.postings, imp.accountId) })
  }

  const docs = [
    ...rowsOldest.map(({ doc }) => DOCUMENT_TYPES.transaction.tombstone(doc, now)),
    ...broughtBack,
    ...joinedTombstones,
    ...targets.values(),
    ...oldestFirst.map(({ doc }) => DOCUMENT_TYPES.import.tombstone(doc, now)),
  ]
  const { applied, changes } = applyKeeping(ctx, docs, now, docs)
  record(ctx, { action: 'removeImport', file: pressedDoc.file }, changes, {
    spends: [],
    accounts: [],
  })
  return outcomeOf(applied, {
    ids: newestFirst.map(({ doc }) => doc.id),
    rows: liveRows.length,
    accounts,
  })
}
