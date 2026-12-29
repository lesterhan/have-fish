// A statement read again in main: each row's id, from its content and account, and its fee's,
// and the account each move reached.

import { createHash } from 'node:crypto'
import type { CsvTable } from '@have-fish/core/csv'
import type { Outcome } from '@have-fish/core/outcome'
import type { StatementRow } from '@have-fish/core/statement'
import type { InputOf } from '../../../shared/commands'
import type { Context } from '../../context'
import { uuidV5 } from '../../ledger/uuid-v5'
import { heldOf, type IdentifiedRow, type IdentifiedRowWithFee } from './held'
import { readAccounts } from './reading'

const VERSION = 'import-fingerprint/v1'
const ID_NAMESPACE = 'e788c43d-d22f-43f1-8d0d-3922a1b0bf78'

function normaliseDescription(description: string): string {
  return description.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
}

function sha256(parts: string[]): string {
  return createHash('sha256').update(JSON.stringify(parts), 'utf8').digest('hex')
}

function identityOf(row: StatementRow): string {
  return JSON.stringify([
    row.move === undefined ? 'regular' : 'move',
    row.date,
    row.amount,
    row.currency,
    ...(row.move === undefined ? [] : [row.move.currency]),
    normaliseDescription(row.description),
  ])
}

function idOf(accountId: string, key: string, other?: string): string {
  const fingerprint = sha256(
    other === undefined ? [VERSION, accountId, key] : [VERSION, accountId, other, key],
  )
  return uuidV5(ID_NAMESPACE, fingerprint)
}

function rowKeys(rows: readonly StatementRow[]): { row: StatementRow; key: string }[] {
  const seen = new Map<string, number>()
  return rows.map((row) => {
    const identity = identityOf(row)
    const occurrence = seen.get(identity) ?? 0
    seen.set(identity, occurrence + 1)
    return { row, key: sha256([VERSION, identity, String(occurrence)]) }
  })
}

/** Each row's id, or none for a move within one currency that no account was placed for. */
function withRowIds(
  accountId: string,
  rows: readonly StatementRow[],
  otherOf: (row: StatementRow) => string | null,
): IdentifiedRow[] {
  return rowKeys(rows).flatMap(({ row, key }) => {
    if (row.move === undefined) return [{ row, id: idOf(accountId, key) }]
    const other = otherOf(row)
    return other === null ? [] : [{ row, id: idOf(accountId, key, other) }]
  })
}

/** One id per statement row, in order, from its content and its account; a move's from both. */
export function rowIds(
  accountId: string,
  rows: readonly StatementRow[],
  other: string | null = null,
): string[] {
  return withRowIds(accountId, rows, () => {
    if (other === null) throw new RangeError('a move needs its other account')
    return other
  }).map(({ id }) => id)
}

/** A fee's id, from its purchase's id and nothing else. */
export function feeIdOf(rowId: string): string {
  return uuidV5(ID_NAMESPACE, sha256([VERSION, 'fee', rowId]))
}

export type IdentifiedAccount = { id: string; currency: string; rows: IdentifiedRowWithFee[] }
export type Identified = {
  accounts: IdentifiedAccount[]
  /** The account a move reached: the one placed for its line, or its currency's account. */
  otherOf: (row: StatementRow) => string | null
  unplaced: number[]
  other: number
  neither: number
  stops: number[]
  missing: string[]
  table: CsvTable
  currencies: string[]
}

/** A statement's file as an import document keeps it: the SHA-256 of its bytes, in hex. */
export function hashOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** A statement read again in main: each account's rows with their ids and fee ids. */
export function readAccountStatement(
  ctx: Context,
  input: InputOf<'import.write'>,
): Outcome<Identified> {
  const read = readAccounts(ctx, input)
  if (!read.ok) return read
  const { accounts, other, neither, stops, missing, table, currencies, within } = read.value
  const accountOf = new Map(accounts.map((account) => [account.currency, account.id]))
  const candidates = new Map<number, { accountId: string; id: string }[]>()
  const candidateRows: IdentifiedRowWithFee[] = []
  for (const account of accounts) {
    for (const { row, key } of rowKeys(account.rows)) {
      if (row.move === undefined || row.move.currency !== row.currency) continue
      const entry = within.get(row.line)
      if (entry === undefined) continue
      const list: { accountId: string; id: string }[] = []
      for (const candidate of entry.others) {
        const id = idOf(account.id, key, candidate)
        candidateRows.push({ row, id, feeId: row.fee === undefined ? null : feeIdOf(id) })
        list.push({ accountId: candidate, id })
      }
      candidates.set(row.line, list)
    }
  }
  const known =
    candidateRows.length === 0 ? new Set<string>() : heldOf(ctx.ledger.db, candidateRows).known
  const placed = new Map<number, string | null>()
  const unplaced: number[] = []
  for (const [line, entry] of within) {
    const accountId = candidates.get(line)?.find((one) => known.has(one.id))?.accountId ?? entry.to
    placed.set(line, accountId)
    if (accountId === null) unplaced.push(line)
  }
  unplaced.sort((a, b) => a - b)
  const otherOf = (row: StatementRow): string | null => {
    if (row.move === undefined) return null
    if (row.move.currency === row.currency) return placed.get(row.line) ?? null
    return accountOf.get(row.move.currency) ?? null
  }
  return {
    ok: true,
    value: {
      accounts: accounts.map((account) => ({
        id: account.id,
        currency: account.currency,
        rows: withRowIds(account.id, account.rows, otherOf).map(({ row, id }) => ({
          row,
          id,
          feeId: row.fee === undefined ? null : feeIdOf(id),
        })),
      })),
      otherOf,
      unplaced,
      other,
      neither,
      stops,
      missing,
      table,
      currencies,
    },
  }
}
