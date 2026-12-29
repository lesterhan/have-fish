// The transfers already in the ledger that a statement's rows could be, and what a yes writes:
// the row, deleted as part of the transfer, whose posting on the row's account takes its day.

import { addDays } from '@have-fish/core/calendar-date'
import type { ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type { StatementRow } from '@have-fish/core/statement'
import type { Context } from '../../context'
import { perConnection } from '../../db/prepared'
import {
  getImport,
  getTransaction,
  joinedImportOf,
  joinedRowsOf,
  joinsThrough,
} from '../../ledger/transaction-rules'
import type { Held } from './held'
import type { Identified } from './identified'

const statements = perConnection((_, db) => ({
  transfersOn: db
    .prepare<{ accountId: string; currency: string; from: string; to: string }, string>(
      `SELECT DISTINCT t.id FROM transactions t
        JOIN postings p ON p.transactionId = t.id
        WHERE p.accountId = :accountId AND p.currency = :currency
          AND t.deletedAt IS NULL AND t.date BETWEEN :from AND :to`,
    )
    .pluck(),
}))

/** The cents a row writes on its own account: what came in, or what left before a part fee. */
export function centsOn(row: StatementRow): number {
  const a = cents(row.amount)
  return row.fee?.on === 'part' ? a + cents(row.fee.amount) : a
}

export type Match = { transfer: TransactionDoc; accountId: string; date: string }

/**
 * For each row the ledger doesn't hold, by line, the transfers it could be: live, between the
 * row's account and another of mine whose import wrote it (not this file), in its currency, at
 * what the row writes there, arriving 1 day before to 7 after it left, with no row joined on the
 * row's account yet, and for a move only one with the account it reached. Nearest day first,
 * then the earlier, then by id.
 */
export function matchesOf(
  db: Context['ledger']['db'],
  statement: Identified,
  held: Held,
  hash: string,
): Map<number, Match[]> {
  const result = new Map<number, Match[]>()
  const imports = new Map<string, ImportDoc | null>()
  const importOf = (id: string): ImportDoc | null => {
    if (!imports.has(id)) imports.set(id, getImport(db, id)?.doc ?? null)
    return imports.get(id) ?? null
  }
  for (const account of statement.accounts) {
    const rows = account.rows.filter(
      ({ row, id }) => !held.known.has(id) && row.paid === undefined && centsOn(row) !== 0,
    )
    if (rows.length === 0) continue
    const days = rows.map(({ row }) => row.date).sort()
    const earliest = days[0]
    const latest = days[days.length - 1]
    if (earliest === undefined || latest === undefined) continue
    const ids = statements(db).transfersOn.all({
      accountId: account.id,
      currency: account.currency,
      from: addDays(earliest, -7),
      to: addDays(latest, 7),
    })
    const kept: Match[] = []
    for (const id of ids) {
      const found = getTransaction(db, id)?.doc
      if (found === undefined || found.origin.source !== 'import') continue
      const imp = importOf(found.origin.importId)
      if (imp === null || imp.accountId === account.id || imp.hash === hash) continue
      if (found.postings.length !== 2) continue
      const onA = found.postings.find((posting) => posting.accountId === account.id)
      const onB = found.postings.find((posting) => posting.accountId === imp.accountId)
      if (onA === undefined || onB === undefined || onA === onB) continue
      if (!joinsThrough(db, found, account.id)) continue
      const joinedOnA = joinedRowsOf(db, found.id).some(
        (row) => joinedImportOf(db, row)?.accountId === account.id,
      )
      if (joinedOnA) continue
      kept.push({
        transfer: found,
        accountId: imp.accountId,
        date: onB.date ?? found.date,
      })
    }
    for (const { row } of rows) {
      const on = centsOn(row)
      const reached = row.move === undefined ? null : statement.otherOf(row)
      const candidates = kept
        .filter((match) => {
          const posting = match.transfer.postings.find(
            (posting) => posting.accountId === account.id,
          )
          if (posting === undefined || cents(posting.amount) !== on) return false
          if (row.move !== undefined && match.accountId !== reached) return false
          return true
        })
        .filter((match) =>
          on > 0
            ? row.date >= addDays(match.date, -1) && row.date <= addDays(match.date, 7)
            : match.date >= addDays(row.date, -1) && match.date <= addDays(row.date, 7),
        )
        .sort((a, b) => {
          const gapA = Math.abs(Date.parse(a.date) - Date.parse(row.date))
          const gapB = Math.abs(Date.parse(b.date) - Date.parse(row.date))
          if (gapA !== gapB) return gapA - gapB
          if (a.date !== b.date) return a.date < b.date ? -1 : 1
          return a.transfer.id < b.transfer.id ? -1 : 1
        })
      if (candidates.length > 0) result.set(row.line, candidates)
    }
  }
  return result
}

/** The transfer each line of `joins` names, by its row's id; refused if one isn't a candidate. */
export function joinsOf(
  db: Context['ledger']['db'],
  statement: Identified,
  held: Held,
  hash: string,
  joins: readonly { line: number; id: string }[],
): Outcome<Map<string, TransactionDoc>> {
  if (joins.length === 0) return { ok: true, value: new Map() }
  const matches = matchesOf(db, statement, held, hash)
  const byLine = new Map<number, { id: string; matches: Match[] }>()
  for (const account of statement.accounts) {
    for (const { row, id } of account.rows) {
      const found = matches.get(row.line)
      if (found !== undefined) byLine.set(row.line, { id, matches: found })
    }
  }
  const result = new Map<string, TransactionDoc>()
  const missing: number[] = []
  for (const join of joins) {
    const row = byLine.get(join.line)
    const candidate = row?.matches.find((match) => match.transfer.id === join.id)
    if (row === undefined || candidate === undefined) {
      missing.push(join.line)
      continue
    }
    result.set(row.id, candidate.transfer)
  }
  if (missing.length > 0) {
    return failure('INPUT_MALFORMED', {
      path: 'joins',
      issue: missing.sort((a, b) => a - b).join(', '),
    })
  }
  return { ok: true, value: result }
}

/** The row deleted as part of `transfer`, and `transfer` again if the row's day changes it. */
export function joinRow(
  transfer: TransactionDoc,
  accountId: string,
  row: { id: string; date: string; description: string; origin: TransactionDoc['origin'] },
  at: number,
): TransactionDoc[] {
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
