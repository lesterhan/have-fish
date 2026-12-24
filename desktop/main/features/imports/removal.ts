// Removing an import: every import document its file wrote at once, and their live rows, as one
// undo step, once the rows sorted or renamed since are counted. A joined transfer stays whole:
// when its own row goes, the row of another file joined into it first comes back as it, and a
// posting keeps a day only while a row still joined from a file still in is on its account.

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
import { wentWithImport } from '../../ledger/transaction-rules'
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

/** A live target's postings with `date` off those whose account isn't in `keeps`. */
function undated(postings: readonly PostingDoc[], keeps: ReadonlySet<string>): PostingDoc[] {
  return postings.map((posting) => {
    if (posting.date === undefined || keeps.has(posting.accountId)) return posting
    const { date, ...rest } = posting
    return rest
  })
}

type JoinedRow = { row: TransactionDoc; targetId: string }

/** The rows joined into one of `ids`, skipping the file's own joined rows. */
function rowsJoinedInto(
  db: Context['ledger']['db'],
  ids: readonly string[],
  fileJoinedIds: ReadonlySet<string>,
  purpose: 'broughtBack' | 'kept',
): JoinedRow[] {
  const rows: JoinedRow[] = []
  for (const id of statements(db).joinedTo.all(JSON.stringify(ids))) {
    if (fileJoinedIds.has(id)) continue
    const row = getDocument(db, 'transaction', id)?.doc
    const targetId = row?.joinedInto
    if (row === undefined || targetId === undefined) {
      throw new RangeError(
        purpose === 'broughtBack'
          ? 'a row joined into a live row of the file'
          : 'a row joined into a live target',
      )
    }
    rows.push({ row, targetId })
  }
  return rows
}

/** What the joined rows of a removal leave: the row brought back, tombstones and live targets. */
function joinedDocs(
  db: Context['ledger']['db'],
  liveRows: readonly TransactionDoc[],
  joinedRows: readonly TransactionDoc[],
  now: number,
): TransactionDoc[] {
  const liveRowIds = new Set(liveRows.map((doc) => doc.id))
  const fileJoinedIds = new Set(joinedRows.map((doc) => doc.id))

  const chosen = new Map<string, { doc: TransactionDoc; joinedAt: number }>()
  for (const { row, targetId } of rowsJoinedInto(
    db,
    liveRows.map((doc) => doc.id),
    fileJoinedIds,
    'broughtBack',
  )) {
    const joinedAt = row.deletedAt
    if (joinedAt === null) throw new RangeError('a live row naming a transfer')
    const seen = chosen.get(targetId)
    if (
      seen === undefined ||
      joinedAt < seen.joinedAt ||
      (joinedAt === seen.joinedAt && row.id < seen.doc.id)
    ) {
      chosen.set(targetId, { doc: row, joinedAt })
    }
  }

  const broughtBack = liveRows.flatMap((live) => {
    const stored = chosen.get(live.id)
    if (stored === undefined) return []
    const { joinedInto, ...row } = stored.doc
    return [{ ...row, postings: live.postings, deletedAt: null }]
  })

  const joinedTombstones: TransactionDoc[] = []
  const liveTargets = new Map<string, TransactionDoc>()
  for (const doc of joinedRows) {
    const targetId = doc.joinedInto
    if (targetId === undefined) throw new RangeError('a joined row without its transfer')
    const found = getDocument(db, 'transaction', targetId)
    if (found === null) throw new RangeError('a joined row without its transfer')
    const target = found.doc
    const amongLiveRows = liveRowIds.has(targetId)
    let state: 'live' | 'amongLiveRows' | 'wentWithImport' | 'handDeleted'
    if (target.deletedAt === null) {
      state = amongLiveRows ? 'amongLiveRows' : 'live'
    } else if (
      target.origin.source === 'import' &&
      wentWithImport(target, getDocument(db, 'import', target.origin.importId)?.doc ?? null)
    ) {
      state = 'wentWithImport'
    } else {
      state = 'handDeleted'
    }
    if (state === 'handDeleted') continue
    joinedTombstones.push(DOCUMENT_TYPES.transaction.tombstone(doc, now))
    if (state === 'live') liveTargets.set(targetId, target)
  }

  if (liveTargets.size === 0) return [...broughtBack, ...joinedTombstones]
  const keptByTarget = new Map<string, Set<string>>()
  for (const { row, targetId } of rowsJoinedInto(
    db,
    [...liveTargets.keys()],
    fileJoinedIds,
    'kept',
  )) {
    if (row.origin.source !== 'import') continue
    const imp = getDocument(db, 'import', row.origin.importId)?.doc ?? null
    if (imp === null || imp.deletedAt !== null) continue
    const kept = keptByTarget.get(targetId) ?? new Set<string>()
    kept.add(imp.accountId)
    keptByTarget.set(targetId, kept)
  }

  const targets: TransactionDoc[] = []
  for (const [targetId, target] of liveTargets) {
    const keeps = keptByTarget.get(targetId) ?? new Set<string>()
    const lost = target.postings.some(
      (posting) => posting.date !== undefined && !keeps.has(posting.accountId),
    )
    if (!lost) continue
    targets.push({ ...target, postings: undated(target.postings, keeps) })
  }
  return [...broughtBack, ...joinedTombstones, ...targets]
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
  const docs = [
    ...rowsOldest.map(({ doc }) => DOCUMENT_TYPES.transaction.tombstone(doc, now)),
    ...joinedDocs(
      db,
      liveRows.map(({ doc }) => doc),
      joinedRows.map(({ doc }) => doc),
      now,
    ),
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
