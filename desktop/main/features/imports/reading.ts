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

function checkedAccount(ctx: Context, id: string, into?: string): Outcome<string> {
  const db = ctx.ledger.db
  const stored = getDocument(db, 'account', id)
  if (stored === null || !isAddable(stored.doc.kind) || id === into) {
    return failure('ACCOUNT_NOT_FOUND', { accountId: id })
  }
  const account = stored.doc
  if (account.deletedAt !== null) {
    return failure('ACCOUNT_DELETED', { accountId: id })
  }
  if (account.currency === null) {
    return failure('ACCOUNT_NOT_LOCKED', { accountId: id })
  }
  return { ok: true, value: account.currency }
}

export function readAccounts(ctx: Context, input: InputOf<'import.write'>): Outcome<Reading> {
  const into = checkedAccount(ctx, input.accountId)
  if (!into.ok) return into
  const locked = into.value
  const mapping: Mapping = input.mapping
  let otherAccount: string | null = null
  let otherCurrency: string | undefined
  if (mapping.amount.kind === 'direction' && mapping.amount.move !== undefined) {
    const otherId = mapping.amount.move.account
    const other = checkedAccount(ctx, otherId, input.accountId)
    if (!other.ok) return other
    otherAccount = otherId
    otherCurrency = other.value
  }
  const entries: { id: string; currency: string }[] = []
  for (const entry of input.byCurrency ?? []) {
    const checked = checkedAccount(ctx, entry.accountId, input.accountId)
    if (!checked.ok) return checked
    if (checked.value !== entry.currency) {
      return failure('ACCOUNT_CURRENCY_LOCKED', {
        accountId: entry.accountId,
        currency: entry.currency,
        locked: checked.value,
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
