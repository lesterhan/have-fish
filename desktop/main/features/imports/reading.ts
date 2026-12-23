// Reading a statement again in main for the accounts it goes into, after checking each one.

import { isAddable } from '@have-fish/core/account-kind'
import { readByCurrency } from '@have-fish/core/by-currency'
import { readCsv } from '@have-fish/core/csv'
import { failure, type Outcome } from '@have-fish/core/outcome'
import type { Mapping, StatementRow } from '@have-fish/core/statement'
import type { InputOf } from '../../../shared/commands'
import type { Context } from '../../context'
import { getDocument } from '../../ledger/store'

export type AccountRead = {
  id: string
  currency: string
  rows: StatementRow[]
}

export type Reading = {
  accounts: AccountRead[]
  otherAccount: string | null
  other: number
  neither: number
}

export function readAccounts(ctx: Context, input: InputOf<'import.write'>): Outcome<Reading> {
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
  let otherAccount: string | null = null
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
    otherAccount = otherId
    otherCurrency = storedOther.doc.currency
  }
  const entries: { id: string; currency: string }[] = []
  for (const entry of input.byCurrency ?? []) {
    const storedEntry = getDocument(db, 'account', entry.accountId)
    if (
      storedEntry === null ||
      !isAddable(storedEntry.doc.kind) ||
      entry.accountId === input.accountId
    ) {
      return failure('ACCOUNT_NOT_FOUND', { accountId: entry.accountId })
    }
    const picked = storedEntry.doc
    if (picked.deletedAt !== null) {
      return failure('ACCOUNT_DELETED', { accountId: entry.accountId })
    }
    if (picked.currency === null) {
      return failure('ACCOUNT_NOT_LOCKED', { accountId: entry.accountId })
    }
    if (picked.currency !== entry.currency) {
      return failure('ACCOUNT_CURRENCY_LOCKED', {
        accountId: entry.accountId,
        currency: entry.currency,
        locked: picked.currency,
      })
    }
    if (entry.currency === locked) {
      return failure('ACCOUNT_NOT_FOUND', { accountId: entry.accountId })
    }
    entries.push({ id: entry.accountId, currency: entry.currency })
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(input.bytes)
  } catch {
    return failure('STATEMENT_UNREADABLE', { file: input.file })
  }
  const parsed = readCsv(text)
  if (!parsed.ok) return failure('STATEMENT_UNREADABLE', { file: input.file })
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
  const read = readByCurrency(
    parsed.table,
    mapping,
    locked,
    entries.map((entry) => entry.currency),
    otherCurrency,
  )
  if (!read.ok) return failure('STATEMENT_UNREADABLE', { file: input.file })
  const written = new Set([locked, ...entries.map((entry) => entry.currency)])
  const other = read.rows.filter((row) => !written.has(row.currency)).length
  const accounts: AccountRead[] = [
    {
      id: input.accountId,
      currency: locked,
      rows: read.rows.filter((row) => row.currency === locked),
    },
    ...entries.map((entry) => ({
      id: entry.id,
      currency: entry.currency,
      rows: read.rows.filter((row) => row.currency === entry.currency),
    })),
  ]
  return {
    ok: true,
    value: { accounts, otherAccount, other, neither: read.neither.length },
  }
}
