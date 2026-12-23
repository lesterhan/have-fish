// Writing a bank statement's rows into the account of each of its currencies as one batch,
// with an import document for each account written into and one undo step.

import { createHash, randomUUID } from 'node:crypto'
import type { AccountDoc, ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents } from '@have-fish/core/money'
import type { Outcome } from '@have-fish/core/outcome'
import { CONVERSION, FEES, UNSORTED, UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import type { StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ImportWritten, InputOf } from '../../../shared/commands'
import { accountFor, outcomeOf, postingsOf } from '../../commands/applied'
import type { Context } from '../../context'
import { heldIds, liveIds } from '../../ledger/store'
import { uuidV5 } from '../../ledger/uuid-v5'
import { applyKeeping, record } from '../../undo/steps'
import { readAccounts } from './reading'

const VERSION = 'import-fingerprint/v1'
const ID_NAMESPACE = 'e788c43d-d22f-43f1-8d0d-3922a1b0bf78'

function normaliseDescription(description: string): string {
  return description.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
}

function sha256(parts: string[]): string {
  return createHash('sha256').update(JSON.stringify(parts), 'utf8').digest('hex')
}

type IdentifiedRow = { row: StatementRow; id: string }

function withRowIds(
  accountId: string,
  rows: readonly StatementRow[],
  other: string | null,
): IdentifiedRow[] {
  const seen = new Map<string, number>()
  return rows.map((row) => {
    const identity =
      row.move === undefined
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
    const occurrence = seen.get(identity) ?? 0
    seen.set(identity, occurrence + 1)
    const key = sha256([VERSION, identity, String(occurrence)])
    if (row.move !== undefined) {
      if (other === null) throw new RangeError('a move needs its other account')
      const fingerprint = sha256([VERSION, accountId, other, key])
      return { row, id: uuidV5(ID_NAMESPACE, fingerprint) }
    }
    const fingerprint = sha256([VERSION, accountId, key])
    return { row, id: uuidV5(ID_NAMESPACE, fingerprint) }
  })
}

/** One id per statement row, in order, from its content and its account; a move's from both. */
export function rowIds(
  accountId: string,
  rows: readonly StatementRow[],
  other: string | null = null,
): string[] {
  return withRowIds(accountId, rows, other).map(({ id }) => id)
}

/** A fee's id, from its purchase's id and nothing else. */
export function feeIdOf(rowId: string): string {
  return uuidV5(ID_NAMESPACE, sha256([VERSION, 'fee', rowId]))
}

type Held = { known: ReadonlySet<string>; live: ReadonlySet<string> }

/** Which of the rows' ids and fee ids the ledger holds, and which purchases with a fee are live. */
function heldOf(db: Context['ledger']['db'], rows: readonly IdentifiedRowWithFee[]): Held {
  return {
    known: heldIds(
      db,
      rows.flatMap(({ id, feeId }) => (feeId === null ? [id] : [id, feeId])),
    ),
    live: liveIds(
      db,
      rows.filter(({ feeId }) => feeId !== null).map(({ id }) => id),
    ),
  }
}

/** Whether a row's fee is written, given its id and what the ledger holds. */
function writesFee({ row, id }: IdentifiedRow, feeId: string, { known, live }: Held): boolean {
  if (known.has(feeId)) return false
  if (!known.has(id)) return true
  // A removed purchase stays out with its fee, and a live one already took out a part-of fee.
  return live.has(id) && row.fee?.on === 'top'
}

type IdentifiedRowWithFee = IdentifiedRow & { feeId: string | null }
type IdentifiedAccount = {
  id: string
  currency: string
  other: string | null
  rows: IdentifiedRowWithFee[]
}
type Identified = {
  accounts: IdentifiedAccount[]
  other: number
  neither: number
}

function readAccountStatement(ctx: Context, input: InputOf<'import.write'>): Outcome<Identified> {
  const read = readAccounts(ctx, input)
  if (!read.ok) return read
  const { accounts, otherAccount, other, neither } = read.value
  return {
    ok: true,
    value: {
      accounts: accounts.map((account, at) => {
        const otherId = at === 0 ? otherAccount : null
        return {
          id: account.id,
          currency: account.currency,
          other: otherId,
          rows: withRowIds(account.id, account.rows, otherId).map(({ row, id }) => ({
            row,
            id,
            feeId: row.fee === undefined ? null : feeIdOf(id),
          })),
        }
      }),
      other,
      neither,
    },
  }
}

/**
 * Reads a statement again in main and writes its new rows into the account of each currency it
 * goes into, with an import document per account and one undo step. A row the ledger already
 * holds is skipped.
 */
export function writeImport(ctx: Context, input: InputOf<'import.write'>): Outcome<ImportWritten> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const { accounts: identifiedAccounts, other, neither } = shared.value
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
    if (reached === undefined || account.other === null) {
      throw new RangeError('a move needs its other account')
    }
    const amount = cents(row.amount)
    const fromCents = row.fee?.on === 'part' ? amount + fee : amount
    const from = { accountId: account.id, cents: fromCents, currency: account.currency }
    const to = {
      accountId: account.other,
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

  // Applied in reverse: one write's imports list newest version first, so Into's lists first.
  const docs = [...madeAccounts, ...writtenRows, ...importDocs.toReversed()]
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

/** The lines of a statement's rows in a currency it goes into that the ledger holds already. */
export function knownLines(ctx: Context, input: InputOf<'import.known'>): Outcome<number[]> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const rows = shared.value.accounts.flatMap((account) => account.rows)
  const held = heldOf(ctx.ledger.db, rows)
  return {
    ok: true,
    value: rows
      .filter(
        ({ row, id, feeId }) =>
          held.known.has(id) && (feeId === null || !writesFee({ row, id }, feeId, held)),
      )
      .map(({ row }) => row.line)
      .sort((a, b) => a - b),
  }
}
