// Reading a statement again in main for the accounts it goes into, after checking each one.

import { isAddable } from '@have-fish/core/account-kind'
import { readCsv } from '@have-fish/core/csv'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { type Mapping, readStatement, type StatementRow } from '@have-fish/core/statement'
import type { InputOf } from '../../../shared/commands'
import type { Context } from '../../context'
import { getDocument } from '../../ledger/store'

export type AccountRead = {
  locked: string
  other: string | null
  rows: StatementRow[]
  neither: number
}

function readStatementRows(
  input: Pick<InputOf<'import.write'>, 'file' | 'bytes' | 'mapping'>,
  locked: string,
  other: string | undefined,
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
  const read = readStatement(parsed.table, mapping, locked, other)
  return read.ok
    ? { ok: true, value: { rows: read.rows, neither: read.neither.length } }
    : failure('STATEMENT_UNREADABLE', { file: input.file })
}

export function readAccount(ctx: Context, input: InputOf<'import.write'>): Outcome<AccountRead> {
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
  const mapping: Mapping = input.mapping
  let other: string | null = null
  let otherCurrency: string | undefined
  if (mapping.amount.kind === 'direction' && mapping.amount.move !== undefined) {
    const otherId = mapping.amount.move.account
    const storedOther = getDocument(db, 'account', otherId)
    if (storedOther === null || !isAddable(storedOther.doc.kind) || otherId === input.accountId) {
      return failure('ACCOUNT_NOT_FOUND', { accountId: otherId })
    }
    if (storedOther.doc.deletedAt !== null) {
      return failure('ACCOUNT_DELETED', { accountId: otherId })
    }
    if (storedOther.doc.currency === null) {
      return failure('ACCOUNT_NOT_LOCKED', { accountId: otherId })
    }
    other = otherId
    otherCurrency = storedOther.doc.currency
  }
  const read = readStatementRows(input, locked, otherCurrency)
  if (!read.ok) return read
  return {
    ok: true,
    value: { locked, other, rows: read.value.rows, neither: read.value.neither },
  }
}
