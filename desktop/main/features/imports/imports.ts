// Writing a bank statement's rows into the account of each of its currencies as one batch,
// with an import document for each account written into and one undo step.

import { randomUUID } from 'node:crypto'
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
import { joinRow } from '../../ledger/transaction-rules'
import { applyKeeping, record } from '../../undo/steps'
import { keptFormat } from './formats'
import { heldOf, writesFee } from './held'
import { hashOf, type IdentifiedAccount, readAccountStatement } from './identified'
import { centsOn, joinsOf } from './transfers'

/**
 * Reads a statement again in main and writes its new rows into the account of each currency it
 * goes into, with an import document per account and one undo step. A row the ledger already
 * holds is skipped, unless it was taken out with its import.
 * A row `joins` names a transfer for is written deleted, as part of it, which takes the row's day.
 * It refuses a file that leaves a row with a transfer it could be unanswered.
 * It keeps the format the file was read with, beside the imports, outside the undo step.
 * A move goes into the account of the currency it reached, under the import of the one it left.
 * A move within one currency goes into the account given for it, or the one the ledger already
 * holds it under. It refuses a file with a row in, or a move into, a currency with no account here.
 * It refuses a file with a row that stops it: a fee in another currency, money in that arrived
 * in another, or a move of no money with a fee.
 */
export function writeImport(ctx: Context, input: InputOf<'import.write'>): Outcome<ImportWritten> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const {
    accounts: identifiedAccounts,
    otherOf,
    unplaced,
    other,
    neither,
    stops,
    missing,
  } = shared.value
  if (missing.length > 0) {
    return failure('INPUT_MALFORMED', {
      path: 'byCurrency',
      issue: missing.join(', '),
    })
  }
  if (stops.length > 0) {
    return failure('INPUT_MALFORMED', { path: 'bytes', issue: stops.join(', ') })
  }
  if (unplaced.length > 0) {
    return failure('INPUT_MALFORMED', { path: 'movedTo', issue: unplaced.join(', ') })
  }
  const db = ctx.ledger.db
  const allRows = identifiedAccounts.flatMap((account) => account.rows)
  const held = heldOf(db, allRows)
  const hash = hashOf(input.bytes)
  const yeses = joinsOf(db, shared.value, held, hash, input.joins ?? [])
  if (!yeses.ok) return yeses
  const now = ctx.now()
  const made = { createdAt: now, deviceId: ctx.ledger.meta.deviceId }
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
  ): ReturnType<typeof legsOf> => {
    const on = centsOn(row)
    if (on >= 0) {
      const income = own(UNSORTED_INCOME)
      return legsOf({
        from: { accountId: income, cents: -on, currency: account.currency },
        to: { accountId: account.id, cents: on, currency: account.currency },
      })
    }
    const unsorted = own(UNSORTED)
    if (row.paid === undefined) {
      return legsOf({
        from: { accountId: account.id, cents: on, currency: account.currency },
        to: { accountId: unsorted, cents: -on, currency: account.currency },
      })
    }
    return legsOf({
      from: { accountId: account.id, cents: on, currency: account.currency },
      to: {
        accountId: unsorted,
        cents: cents(row.paid.amount),
        currency: row.paid.currency,
      },
      via: own(CONVERSION),
    })
  }

  const moveLegs = (account: IdentifiedAccount, row: StatementRow): ReturnType<typeof legsOf> => {
    const reached = row.move
    if (reached === undefined) throw new RangeError('a move needs its other account')
    const otherId = otherOf(row)
    if (otherId === null) throw new RangeError('a move needs its other account')
    const from = { accountId: account.id, cents: centsOn(row), currency: account.currency }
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
      const joinedTo = yeses.value.get(id)
      if (held.known.has(id)) {
        skipped += 1
      } else {
        if (joinedTo !== undefined) {
          writtenRows.push(
            ...joinRow(
              joinedTo,
              account.id,
              { id, date: row.date, description: row.description, origin },
              now,
            ),
          )
        } else {
          const legs = row.move === undefined ? purchaseLegs(account, row) : moveLegs(account, row)
          writtenRows.push(transaction(id, row.description, legs))
        }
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
