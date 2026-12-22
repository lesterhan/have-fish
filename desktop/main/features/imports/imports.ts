// Writing a bank statement's rows into one account as one batch, with an import document and
// one undo step.

import { createHash, randomUUID } from 'node:crypto'
import { isAddable } from '@have-fish/core/account-kind'
import { readCsv } from '@have-fish/core/csv'
import type { AccountDoc, ImportDoc, TransactionDoc } from '@have-fish/core/documents'
import { cents } from '@have-fish/core/money'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { UNSORTED, UNSORTED_INCOME } from '@have-fish/core/own-accounts'
import { legsOf } from '@have-fish/core/shapes'
import { type Mapping, readStatement, type StatementRow } from '@have-fish/core/statement'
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

/** One id per statement row, in order, from its content and its account. */
export function rowIds(accountId: string, rows: readonly StatementRow[]): string[] {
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
    return uuidV5(ID_NAMESPACE, fingerprint)
  })
}

/**
 * Reads a statement again in main and writes its new rows into one account, with one import
 * document and one undo step. A row the ledger already holds is skipped.
 */
export function writeImport(ctx: Context, input: InputOf<'import.write'>): Outcome<ImportWritten> {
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
    mapping.description,
    ...(mapping.currency === null ? [] : [mapping.currency]),
  ]
  if (!columns.every((column) => parsed.table.header.includes(column))) {
    return failure('STATEMENT_UNREADABLE', { file: input.file })
  }
  const read = readStatement(parsed.table, mapping, locked)
  if (!read.ok) return failure('STATEMENT_UNREADABLE', { file: input.file })

  const rows = read.rows
  const ids = rowIds(input.accountId, rows)
  const known = heldIds(db, ids)
  const now = ctx.now()
  const made = { createdAt: now, deviceId: ctx.ledger.meta.deviceId }
  const importId = randomUUID()
  const accounts: AccountDoc[] = []
  const writtenRows: TransactionDoc[] = []
  let written = 0
  let skipped = 0
  let other = 0
  let from = ''
  let to = ''
  let unsortedId: string | undefined
  let incomeId: string | undefined

  for (const [index, row] of rows.entries()) {
    if (row.currency !== locked) {
      other += 1
      continue
    }
    if (from === '' || row.date < from) from = row.date
    if (to === '' || row.date > to) to = row.date
    const id = ids[index]
    if (id === undefined) throw new RangeError('rowId')
    if (known.has(id)) {
      skipped += 1
      continue
    }
    const amount = cents(row.amount)
    let legs: ReturnType<typeof legsOf>
    if (amount < 0) {
      if (unsortedId === undefined) {
        const madeAccount = accountFor(db, UNSORTED, made)
        unsortedId = madeAccount.id
        accounts.push(...madeAccount.made)
      }
      legs = legsOf({
        from: { accountId: input.accountId, cents: amount, currency: locked },
        to: { accountId: unsortedId, cents: -amount, currency: locked },
      })
    } else {
      if (incomeId === undefined) {
        const madeAccount = accountFor(db, UNSORTED_INCOME, made)
        incomeId = madeAccount.id
        accounts.push(...madeAccount.made)
      }
      legs = legsOf({
        from: { accountId: incomeId, cents: -amount, currency: locked },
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
      origin: {
        source: 'import',
        ...made,
        file: input.file,
        line: row.line,
        text: row.description,
        importId,
      },
    })
    written += 1
  }

  if (written === 0) {
    return { ok: true, value: { id: null, written: 0, skipped, other } }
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
  return outcomeOf(applied, { id: importId, written, skipped, other })
}
