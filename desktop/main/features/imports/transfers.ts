// The transfers already in the ledger that a statement's rows could be, and those it should hold
// a row of; and what a yes writes: the row, deleted as part of the transfer, whose posting on the
// row's account takes its day.

import { addDays } from '@have-fish/core/calendar-date'
import type { TransactionDoc } from '@have-fish/core/documents'
import { cents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type { StatementRow } from '@have-fish/core/statement'
import type { Context } from '../../context'
import { perConnection } from '../../db/prepared'
import {
  getTransaction,
  joinedImportOf,
  joinedRowsOf,
  joinsThrough,
} from '../../ledger/transaction-rules'
import type { Held } from './held'
import type { Identified } from './identified'

const statements = perConnection((_, db) => ({
  // Led by the file's days, so the read grows with them and not with the account's history.
  transfersOn: db.prepare<
    { accountId: string; currency: string; from: string; to: string; hash: string },
    { id: string; accountId: string }
  >(
    `SELECT t.id, i.accountId FROM transactions t
        JOIN imports i ON i.id = t.originImportId
        WHERE t.deletedAt IS NULL AND t.date BETWEEN :from AND :to
          AND i.accountId <> :accountId AND i.hash <> :hash
          AND EXISTS (SELECT 1 FROM postings p WHERE p.transactionId = t.id
            AND p.accountId = :accountId AND p.currency = :currency)`,
  ),
}))

/** The cents a row writes on its own account: what came in, or what left before a part fee. */
export function centsOn(row: StatementRow): number {
  const a = cents(row.amount)
  return row.fee?.on === 'part' ? a + cents(row.fee.amount) : a
}

export type Match = { transfer: TransactionDoc; accountId: string; date: string }

/** A transfer a file should hold a row of: what it moves on the file's account, and its day. */
export type Due = Match & { onId: string; amount: string }

/** The days a row of a transfer could carry: from the day before it left to seven after, for a
 * row in; from seven days before it arrived to the day after, for a row out. */
function spanOf(onCents: number, date: string): { from: string; to: string } {
  return onCents > 0
    ? { from: addDays(date, -1), to: addDays(date, 7) }
    : { from: addDays(date, -7), to: addDays(date, 1) }
}

/**
 * For each row the ledger doesn't hold and that paid in its own currency, by line, its id and
 * the transfers it could be: live, between the row's account and another of mine whose import
 * wrote it (not this file), in its currency, at what the row writes there, arriving 1 day before
 * to 7 after it left, with no row joined on the row's account yet, and for a move only one with
 * the account it reached. One on the row's side of its day first (left on or before a row in,
 * arrived on or after a row out), then the nearest, then by id. And the transfers the file
 * should hold a row of by its days, near the rows it asks about, that no row it doesn't ask
 * about could be, by day, then id.
 */
export function matchesOf(
  db: Context['ledger']['db'],
  statement: Identified,
  held: Held,
  hash: string,
): { byLine: Map<number, { rowId: string; matches: Match[] }>; due: Due[] } {
  const result = new Map<number, { rowId: string; matches: Match[] }>()
  const due: Due[] = []
  // A stopped row is left out of the rows, so it can't keep a transfer quiet; and a file that
  // stops can't be imported, so nothing is named for it until the stop is cleared.
  const stopped = statement.stops.length > 0
  for (const account of statement.accounts) {
    const rows = account.rows.filter(({ row, id }) => !held.known.has(id) && row.paid === undefined)
    if (rows.length === 0) continue
    const days = rows.map(({ row }) => row.date).sort()
    const earliest = days[0]
    const latest = days[days.length - 1]
    if (earliest === undefined || latest === undefined) continue
    const allDays = account.rows.map(({ row }) => row.date).sort()
    const firstDay = allDays[0]
    const lastDay = allDays[allDays.length - 1]
    if (firstDay === undefined || lastDay === undefined) continue
    const unasked = new Map<number, { date: string }[]>()
    for (const { row, id } of account.rows) {
      if (!held.known.has(id) && row.paid === undefined) continue
      const on = centsOn(row)
      const bucket = unasked.get(on) ?? []
      bucket.push(row)
      unasked.set(on, bucket)
    }
    const found = statements(db).transfersOn.all({
      accountId: account.id,
      currency: account.currency,
      from: addDays(earliest, -7),
      to: addDays(latest, 7),
      hash,
    })
    const buckets = new Map<number, Match[]>()
    for (const { id: transferId, accountId: otherId } of found) {
      const transfer = getTransaction(db, transferId)?.doc
      if (transfer === undefined) continue
      if (transfer.postings.length !== 2) continue
      const onA = transfer.postings.find((posting) => posting.accountId === account.id)
      const onB = transfer.postings.find((posting) => posting.accountId === otherId)
      if (onA === undefined || onB === undefined) continue
      if (!joinsThrough(db, transfer, account.id)) continue
      const joinedOnA = joinedRowsOf(db, transfer.id).some(
        (row) => joinedImportOf(db, row)?.accountId === account.id,
      )
      if (joinedOnA) continue
      const onCents = cents(onA.amount)
      const match: Match = { transfer, accountId: otherId, date: onB.date ?? transfer.date }
      const bucket = buckets.get(onCents) ?? []
      bucket.push(match)
      buckets.set(onCents, bucket)
      const span = spanOf(onCents, match.date)
      if (
        !stopped &&
        span.from >= firstDay &&
        span.to <= lastDay &&
        span.to >= earliest &&
        span.from <= latest &&
        !(unasked.get(onCents) ?? []).some((row) => row.date >= span.from && row.date <= span.to)
      ) {
        due.push({
          transfer,
          accountId: otherId,
          date: match.date,
          onId: account.id,
          amount: onA.amount,
        })
      }
    }
    for (const { row, id } of rows) {
      const on = centsOn(row)
      const reached = row.move === undefined ? null : statement.otherOf(row)
      const candidates = (buckets.get(on) ?? [])
        .filter((match) => row.move === undefined || match.accountId === reached)
        .filter((match) => {
          const span = spanOf(on, match.date)
          return row.date >= span.from && row.date <= span.to
        })
        .sort((a, b) => {
          const side = (match: Match) =>
            on > 0 ? (match.date <= row.date ? 0 : 1) : match.date >= row.date ? 0 : 1
          if (side(a) !== side(b)) return side(a) - side(b)
          const gapA = Math.abs(Date.parse(a.date) - Date.parse(row.date))
          const gapB = Math.abs(Date.parse(b.date) - Date.parse(row.date))
          if (gapA !== gapB) return gapA - gapB
          return a.transfer.id < b.transfer.id ? -1 : 1
        })
      if (candidates.length > 0) result.set(row.line, { rowId: id, matches: candidates })
    }
  }
  due.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    return a.transfer.id < b.transfer.id ? -1 : 1
  })
  return { byLine: result, due }
}

/** The transfer each yes of `joins` names, by its row's id. Refused, by line, where a yes isn't
 * one of its row's candidates or a row with candidates has no answer. */
export function joinsOf(
  db: Context['ledger']['db'],
  statement: Identified,
  held: Held,
  hash: string,
  joins: readonly { line: number; id: string | null }[],
): Outcome<Map<string, TransactionDoc>> {
  const { byLine: matches } = matchesOf(db, statement, held, hash)
  const result = new Map<string, TransactionDoc>()
  const missing: number[] = []
  for (const join of joins) {
    if (join.id === null) continue
    const entry = matches.get(join.line)
    const candidate = entry?.matches.find((match) => match.transfer.id === join.id)
    if (entry === undefined || candidate === undefined) {
      missing.push(join.line)
      continue
    }
    result.set(entry.rowId, candidate.transfer)
  }
  const rows = new Map<number, StatementRow>()
  for (const account of statement.accounts) {
    for (const { row } of account.rows) rows.set(row.line, row)
  }
  const named = new Set(joins.map((join) => join.line))
  for (const line of matches.keys()) {
    if (named.has(line)) continue
    const row = rows.get(line)
    if (row === undefined) continue
    missing.push(line)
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
