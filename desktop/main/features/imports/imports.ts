// Writing a bank statement's rows into one account as one batch, with an import document and
// one undo step.

import { createHash, randomUUID } from 'node:crypto'
import { isAddable } from '@have-fish/core/account-kind'
import { readCsv } from '@have-fish/core/csv'
import type { AccountDoc, ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { CONVERSION, FEES, UNSORTED, UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import { type Mapping, readStatement, type StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ImportWritten, InputOf } from '../../../shared/commands'
import { accountFor, outcomeOf, postingsOf } from '../../commands/applied'
import type { Context } from '../../context'
import { getDocument, heldIds } from '../../ledger/store'
import { uuidV5 } from '../../ledger/uuid-v5'
import { applyKeeping, record } from '../../undo/steps'

const VERSION = 'import-fingerprint/v1'
const ID_NAMESPACE = 'e788c43d-d22f-43f1-8d0d-3922a1b0bf78'

function normaliseDescription(description: string): string {
  return description.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
}

function sha256(parts: string[]): string {
  return createHash('sha256').update(JSON.stringify(parts), 'utf8').digest('hex')
}

type IdentifiedRow = { row: StatementRow; id: string }

function withRowIds(accountId: string, rows: readonly StatementRow[]): IdentifiedRow[] {
  const seen = new Map<string, number>()
  return rows.map((row) => {
    const identity = JSON.stringify([
      'regular',
      row.date,
      row.amount,
      row.currency,
      normaliseDescription(row.description),
    ])
    const occurrence = seen.get(identity) ?? 0
    seen.set(identity, occurrence + 1)
    const key = sha256([VERSION, identity, String(occurrence)])
    const fingerprint = sha256([VERSION, accountId, key])
    return { row, id: uuidV5(ID_NAMESPACE, fingerprint) }
  })
}

/** One id per statement row, in order, from its content and its account. */
export function rowIds(accountId: string, rows: readonly StatementRow[]): string[] {
  return withRowIds(accountId, rows).map(({ id }) => id)
}

/** A fee's id, from its purchase's id and nothing else. */
export function feeIdOf(rowId: string): string {
  return uuidV5(ID_NAMESPACE, sha256([VERSION, 'fee', rowId]))
}

function readStatementRows(
  input: Pick<InputOf<'import.write'>, 'file' | 'bytes' | 'mapping'>,
  locked: string,
): Outcome<{ rows: StatementRow[]; neither: number }> {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(input.bytes)
  } catch {
    return failure('STATEMENT_UNREADABLE', { file: input.file })
  }
  const parsed = readCsv(text)
  if (!parsed.ok) return failure('STATEMENT_UNREADABLE', { file: input.file })
  const mapping: Mapping = input.mapping
  const columns = [
    mapping.date,
    mapping.amount.column,
    ...(mapping.amount.kind === 'direction' ? [mapping.amount.direction] : []),
    mapping.description,
    ...(mapping.currency === null ? [] : [mapping.currency]),
    ...(mapping.status === undefined ? [] : [mapping.status.column]),
    ...(mapping.paid === undefined ? [] : [mapping.paid.amount, mapping.paid.currency]),
    ...(mapping.fee === undefined
      ? []
      : [mapping.fee.amount, ...(mapping.fee.currency === null ? [] : [mapping.fee.currency])]),
  ]
  if (!columns.every((column) => parsed.table.header.includes(column))) {
    return failure('STATEMENT_UNREADABLE', { file: input.file })
  }
  const read = readStatement(parsed.table, mapping, locked)
  return read.ok
    ? { ok: true, value: { rows: read.rows, neither: read.neither.length } }
    : failure('STATEMENT_UNREADABLE', { file: input.file })
}

type Identified = { locked: string; rows: IdentifiedRow[]; neither: number }

function readAccountStatement(ctx: Context, input: InputOf<'import.write'>): Outcome<Identified> {
  const db = ctx.ledger.db
  const stored = getDocument(db, 'account', input.accountId)
  if (stored === null || !isAddable(stored.doc.kind)) {
    return failure('ACCOUNT_NOT_FOUND', { accountId: input.accountId })
  }
  const account = stored.doc
  if (account.deletedAt !== null) {
    return failure('ACCOUNT_DELETED', { accountId: input.accountId })
  }
  if (account.currency === null) {
    return failure('ACCOUNT_NOT_LOCKED', { accountId: input.accountId })
  }
  const locked = account.currency
  const read = readStatementRows(input, locked)
  if (!read.ok) return read
  return {
    ok: true,
    value: {
      locked,
      rows: withRowIds(input.accountId, read.value.rows),
      neither: read.value.neither,
    },
  }
}

/**
 * Reads a statement again in main and writes its new rows into one account, with one import
 * document and one undo step. A row the ledger already holds is skipped.
 */
export function writeImport(ctx: Context, input: InputOf<'import.write'>): Outcome<ImportWritten> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const { locked, rows: rowsWithIds, neither } = shared.value
  const db = ctx.ledger.db
  const known = heldIds(
    db,
    rowsWithIds.flatMap(({ row, id }) => (row.fee === undefined ? [id] : [id, feeIdOf(id)])),
  )
  const now = ctx.now()
  const made = { createdAt: now, deviceId: ctx.ledger.meta.deviceId }
  const importId = randomUUID()
  const accounts: AccountDoc[] = []
  const writtenRows: TransactionDoc[] = []
  let written = 0
  let skipped = 0
  let other = 0
  let fees = 0
  let from = ''
  let to = ''
  const ownIds = new Map<string, string>()
  const own = (
    at: typeof UNSORTED | typeof UNSORTED_INCOME | typeof CONVERSION | typeof FEES,
  ): string => {
    const existing = ownIds.get(at.path)
    if (existing !== undefined) return existing
    const madeAccount = accountFor(db, at, made)
    ownIds.set(at.path, madeAccount.id)
    accounts.push(...madeAccount.made)
    return madeAccount.id
  }

  for (const { row, id } of rowsWithIds) {
    if (row.currency !== locked) {
      other += 1
      continue
    }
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
    if (known.has(id)) {
      skipped += 1
    } else {
      const amount = cents(row.amount)
      const paidFrom = row.fee?.on === 'part' ? amount + fee : amount
      let legs: ReturnType<typeof legsOf>
      if (amount < 0) {
        const unsorted = own(UNSORTED)
        legs =
          row.paid === undefined
            ? legsOf({
                from: { accountId: input.accountId, cents: paidFrom, currency: locked },
                to: { accountId: unsorted, cents: -paidFrom, currency: locked },
              })
            : legsOf({
                from: { accountId: input.accountId, cents: paidFrom, currency: locked },
                to: {
                  accountId: unsorted,
                  cents: cents(row.paid.amount),
                  currency: row.paid.currency,
                },
                via: own(CONVERSION),
              })
      } else {
        const income = own(UNSORTED_INCOME)
        legs = legsOf({
          from: { accountId: income, cents: -amount, currency: locked },
          to: { accountId: input.accountId, cents: amount, currency: locked },
        })
      }
      writtenRows.push({
        type: 'transaction',
        id,
        date: row.date,
        description: row.description,
        postings: postingsOf(legs),
        ruleId: null,
        deletedAt: null,
        origin,
      })
      written += 1
    }
    if (row.fee !== undefined && !known.has(feeIdOf(id))) {
      writtenRows.push({
        type: 'transaction',
        id: feeIdOf(id),
        date: row.date,
        description: copy.imports.feeFor(row.description),
        postings: postingsOf(
          legsOf({
            from: { accountId: input.accountId, cents: -fee, currency: locked },
            to: { accountId: own(FEES), cents: fee, currency: locked },
          }),
        ),
        ruleId: null,
        deletedAt: null,
        origin,
      })
      fees += 1
    }
  }

  if (written === 0 && fees === 0) {
    return { ok: true, value: { id: null, written: 0, skipped, other, neither } }
  }

  const importDoc: ImportDoc = {
    type: 'import',
    id: importId,
    file: input.file,
    hash: createHash('sha256').update(input.bytes).digest('hex'),
    accountId: input.accountId,
    formatId: null,
    from,
    to,
    written,
    skipped,
    state: 'open',
    deletedAt: null,
    origin: { source: 'manual', ...made },
  }
  const docs = [...accounts, ...writtenRows, importDoc]
  const { applied, changes } = applyKeeping(ctx, docs, now, [importDoc, ...writtenRows])
  record(ctx, { action: 'importFile', file: input.file }, changes)
  return outcomeOf(applied, {
    id: importId,
    written,
    skipped,
    other,
    neither,
    ...(fees > 0 ? { fees } : {}),
  })
}

/** The lines of a statement's rows in the account's currency that the ledger holds already. */
export function knownLines(ctx: Context, input: InputOf<'import.known'>): Outcome<number[]> {
  const shared = readAccountStatement(ctx, input)
  if (!shared.ok) return shared
  const { locked, rows } = shared.value
  const db = ctx.ledger.db
  const inCurrency = rows.filter(({ row }) => row.currency === locked)
  const known = heldIds(
    db,
    inCurrency.flatMap(({ row, id }) => (row.fee === undefined ? [id] : [id, feeIdOf(id)])),
  )
  return {
    ok: true,
    value: inCurrency
      .filter(({ row, id }) => known.has(id) && (row.fee === undefined || known.has(feeIdOf(id))))
      .map(({ row }) => row.line),
  }
}
