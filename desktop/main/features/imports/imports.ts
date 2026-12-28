// Writing a bank statement's rows into the account of each of its currencies as one batch,
// with an import document for each account written into and one undo step.

import { createHash, randomUUID } from 'node:crypto'
import type { CsvTable } from '@have-fish/core/csv'
import type { AccountDoc, ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { CONVERSION, FEES, UNSORTED, UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import type { StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ImportWritten, InputOf } from '../../../shared/commands'
import { accountFor, outcomeOf, postingsOf } from '../../commands/applied'
import type { Context } from '../../context'
import { uuidV5 } from '../../ledger/uuid-v5'
import { applyKeeping, record } from '../../undo/steps'
import { keptFormat } from './formats'
import { heldOf, type IdentifiedRow, type IdentifiedRowWithFee, writesFee } from './held'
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
  return row.move === undefined
    ? JSON.stringify([
        'regular',
        row.date,
        row.amount,
        row.currency,
        normaliseDescription(row.description),
      ])
    : JSON.stringify([
        'move',
        row.date,
        row.amount,
        row.currency,
        row.move.currency,
        normaliseDescription(row.description),
      ])
}

function rowKey(identity: string, occurrence: number): string {
  return sha256([VERSION, identity, String(occurrence)])
}

/** Each row's id, or none for a move within one currency that no account was placed for. */
function withRowIds(
  accountId: string,
  rows: readonly StatementRow[],
  otherOf: (row: StatementRow) => string | null,
): IdentifiedRow[] {
  const seen = new Map<string, number>()
  const out: IdentifiedRow[] = []
  for (const row of rows) {
    const identity = identityOf(row)
    const occurrence = seen.get(identity) ?? 0
    seen.set(identity, occurrence + 1)
    const key = rowKey(identity, occurrence)
    if (row.move !== undefined) {
      const other = otherOf(row)
      if (other === null) continue
      const fingerprint = sha256([VERSION, accountId, other, key])
      out.push({ row, id: uuidV5(ID_NAMESPACE, fingerprint) })
    } else {
      const fingerprint = sha256([VERSION, accountId, key])
      out.push({ row, id: uuidV5(ID_NAMESPACE, fingerprint) })
    }
  }
  return out
}

/** One id per statement row, in order, from its content and its account; a move's from both. */
export function rowIds(
  accountId: string,
  rows: readonly StatementRow[],
  other: string | null = null,
): string[] {
  return withRowIds(accountId, rows, (row) => {
    if (row.move === undefined) return null
    if (other === null) throw new RangeError('a move needs its other account')
    return other
  }).map(({ id }) => id)
}

/** A fee's id, from its purchase's id and nothing else. */
export function feeIdOf(rowId: string): string {
  return uuidV5(ID_NAMESPACE, sha256([VERSION, 'fee', rowId]))
}

type IdentifiedAccount = {
  id: string
  currency: string
  rows: IdentifiedRowWithFee[]
}
type Identified = {
  accounts: IdentifiedAccount[]
  /** The account a move reached: the one placed for its line, or its currency's account. */
  otherOf: (row: StatementRow) => string | null
  unplaced: number[]
  other: number
  neither: number
  missing: string[]
  table: CsvTable
  currencies: string[]
}

/** A statement read again in main: each account's rows with their ids and fee ids. */
export function readAccountStatement(
  ctx: Context,
  input: InputOf<'import.write'>,
): Outcome<Identified> {
  const read = readAccounts(ctx, input)
  if (!read.ok) return read
  const { accounts, other, neither, missing, table, currencies, within } = read.value
  const accountOf = new Map(accounts.map((account) => [account.currency, account.id]))
  const candidates: { line: number; accountId: string; id: string }[] = []
  const candidateRows: IdentifiedRowWithFee[] = []
  const placed = new Map<number, string | null>()
  for (const account of accounts) {
    const seen = new Map<string, number>()
    for (const row of account.rows) {
      const identity = identityOf(row)
      const occurrence = seen.get(identity) ?? 0
      seen.set(identity, occurrence + 1)
      if (row.move === undefined || row.move.currency !== row.currency) continue
      const entry = within.get(row.line)
      if (entry === undefined) continue
      const key = rowKey(identity, occurrence)
      for (const candidate of entry.others) {
        const id = uuidV5(ID_NAMESPACE, sha256([VERSION, account.id, candidate, key]))
        candidates.push({ line: row.line, accountId: candidate, id })
        candidateRows.push({ row, id, feeId: row.fee === undefined ? null : feeIdOf(id) })
      }
      placed.set(row.line, null)
    }
  }
  const known =
    candidateRows.length === 0 ? new Set<string>() : heldOf(ctx.ledger.db, candidateRows).known
  for (const [line, entry] of within) {
    const first = candidates.find((one) => one.line === line && known.has(one.id))
    placed.set(line, first?.accountId ?? entry.to)
  }
  const unplaced = [...placed.entries()]
    .filter(([, accountId]) => accountId === null)
    .map(([line]) => line)
    .sort((a, b) => a - b)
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
      missing,
      table,
      currencies,
    },
  }
}

/**
 * Reads a statement again in main and writes its new rows into the account of each currency it
 * goes into, with an import document per account and one undo step. A row the ledger already
 * holds is skipped, unless it was taken out with its import.
 * It keeps the format the file was read with, beside the imports, outside the undo step.
 * A move goes into the account of the currency it reached, under the import of the one it left.
 * A move within one currency goes into the account given for it, or the one the ledger already
 * holds it under. It refuses a file with a row in, or a move into, a currency with no account here.
 */
export function writeImport(ctx: Context, input: InputOf<'import.write'>): Outcome<ImportWritten> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const { accounts: identifiedAccounts, otherOf, unplaced, other, neither, missing } = shared.value
  if (missing.length > 0) {
    return failure('INPUT_MALFORMED', {
      path: 'byCurrency',
      issue: missing.join(', '),
    })
  }
  if (unplaced.length > 0) {
    return failure('INPUT_MALFORMED', { path: 'movedTo', issue: unplaced.join(', ') })
  }
  const db = ctx.ledger.db
  const allRows = identifiedAccounts.flatMap((account) => account.rows)
  const held = heldOf(db, allRows)
  const now = ctx.now()
  const made = { createdAt: now, deviceId: ctx.ledger.meta.deviceId }
  const hash = createHash('sha256').update(input.bytes).digest('hex')
  const madeAccounts: AccountDoc[] = []
  const writtenRows: TransactionDoc[] = []
  const importDocs: ImportDoc[] = []
  let totalWritten = 0
  let totalSkipped = 0
  let totalFees = 0
  let totalMoves = 0
  const ownIds = new Map<string, string>()
  const own = (at: Pick<AccountDoc, 'path' | 'kind'>): string => {
    const existing = ownIds.get(at.path)
    if (existing !== undefined) return existing
    const madeAccount = accountFor(db, at, made)
    ownIds.set(at.path, madeAccount.id)
    madeAccounts.push(...madeAccount.made)
    return madeAccount.id
  }

  const purchaseLegs = (
    account: IdentifiedAccount,
    row: StatementRow,
    fee: number,
  ): ReturnType<typeof legsOf> => {
    const amount = cents(row.amount)
    const paidFrom = row.fee?.on === 'part' ? amount + fee : amount
    if (amount >= 0) {
      const income = own(UNSORTED_INCOME)
      return legsOf({
        from: { accountId: income, cents: -amount, currency: account.currency },
        to: { accountId: account.id, cents: amount, currency: account.currency },
      })
    }
    const unsorted = own(UNSORTED)
    if (row.paid === undefined) {
      return legsOf({
        from: { accountId: account.id, cents: paidFrom, currency: account.currency },
        to: { accountId: unsorted, cents: -paidFrom, currency: account.currency },
      })
    }
    return legsOf({
      from: { accountId: account.id, cents: paidFrom, currency: account.currency },
      to: {
        accountId: unsorted,
        cents: cents(row.paid.amount),
        currency: row.paid.currency,
      },
      via: own(CONVERSION),
    })
  }

  const moveLegs = (
    account: IdentifiedAccount,
    row: StatementRow,
    fee: number,
  ): ReturnType<typeof legsOf> => {
    const reached = row.move
    if (reached === undefined) throw new RangeError('a move needs its other account')
    const otherId = otherOf(row)
    if (otherId === null) throw new RangeError('a move needs its other account')
    const amount = cents(row.amount)
    const fromCents = row.fee?.on === 'part' ? amount + fee : amount
    const from = { accountId: account.id, cents: fromCents, currency: account.currency }
    const to = {
      accountId: otherId,
      cents: cents(reached.amount),
      currency: reached.currency,
    }
    if (reached.currency === account.currency) return legsOf({ from, to })
    return legsOf({ from, to, via: own(CONVERSION) })
  }

  for (const account of identifiedAccounts) {
    const importId = randomUUID()
    let written = 0
    let skipped = 0
    let fees = 0
    let moves = 0
    let from = ''
    let to = ''
    for (const { row, id, feeId } of account.rows) {
      if (from === '' || row.date < from) from = row.date
      if (to === '' || row.date > to) to = row.date
      const fee = row.fee === undefined ? 0 : cents(row.fee.amount)
      const origin = {
        source: 'import' as const,
        ...made,
        file: input.file,
        line: row.line,
        text: row.description,
        importId,
      }
      const transaction = (
        rowId: string,
        description: string,
        legs: ReturnType<typeof legsOf>,
      ): TransactionDoc => ({
        type: 'transaction',
        id: rowId,
        date: row.date,
        description,
        postings: postingsOf(legs),
        ruleId: null,
        deletedAt: null,
        origin,
      })
      if (held.known.has(id)) {
        skipped += 1
      } else {
        const legs =
          row.move === undefined ? purchaseLegs(account, row, fee) : moveLegs(account, row, fee)
        writtenRows.push(transaction(id, row.description, legs))
        written += 1
        if (row.move !== undefined) moves += 1
      }
      if (feeId !== null && writesFee({ row, id }, feeId, held)) {
        const legs = legsOf({
          from: { accountId: account.id, cents: -fee, currency: account.currency },
          to: { accountId: own(FEES), cents: fee, currency: account.currency },
        })
        writtenRows.push(transaction(feeId, copy.imports.feeFor(row.description), legs))
        fees += 1
      }
    }
    totalWritten += written
    totalSkipped += skipped
    totalFees += fees
    totalMoves += moves
    if (written === 0 && fees === 0) continue
    importDocs.push({
      type: 'import',
      id: importId,
      file: input.file,
      hash,
      accountId: account.id,
      formatId: null,
      from,
      to,
      written,
      skipped,
      state: 'open',
      deletedAt: null,
      origin: { source: 'manual', ...made },
    })
  }

  if (importDocs.length === 0) {
    return {
      ok: true,
      value: { id: null, written: 0, skipped: totalSkipped, other, neither },
    }
  }

  const kept = keptFormat(db, input, shared.value, made)
  // Applied in reverse: one write's imports list newest version first, so Into's lists first.
  // The format the file was read with goes in the batch, outside the undo step, as made accounts do
  const docs = [
    ...madeAccounts,
    ...writtenRows,
    ...importDocs.toReversed().map((doc) => ({ ...doc, formatId: kept.id })),
    ...(kept.doc === null ? [] : [kept.doc]),
  ]
  const { applied, changes } = applyKeeping(ctx, docs, now, [...importDocs, ...writtenRows])
  record(ctx, { action: 'importFile', file: input.file }, changes)
  const first = importDocs[0]
  if (first === undefined) throw new RangeError('a write without an import')
  return outcomeOf(applied, {
    id: first.id,
    written: totalWritten,
    skipped: totalSkipped,
    other,
    neither,
    ...(totalFees > 0 ? { fees: totalFees } : {}),
    ...(totalMoves > 0 ? { moves: totalMoves } : {}),
  })
}
