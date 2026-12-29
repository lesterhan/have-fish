// The accounts a spend names: what can pay, where it goes, and a category or income source by name.

import { randomUUID } from 'node:crypto'
import { isAddable } from '@have-fish/core/account-kind'
import { pathFor } from '@have-fish/core/account-path'
import type { AccountDoc } from '@have-fish/core/documents'
import { failure, type Outcome } from '@have-fish/core/outcome'
import { type INCOME, UNSORTED, WALLET } from '@have-fish/core/own-accounts'
import type Database from 'better-sqlite3'
import type { To } from '../../../shared/commands'
import { accountFor } from '../../commands/applied'
import type { Context } from '../../context'
import { getDocument, liveAccountAt } from '../../ledger/store'
import { assumedFrom } from './spends'

/** An account in a spend or transfer: its currency if it's kept to one, and any doc it needs made. */
export type End = { id: string; currency: string | null; made: AccountDoc[] }

export type Made = { createdAt: number; deviceId: string }

/** The account named, or the one assumed: the wallet, made in the same batch if it's new. */
export function paidFrom(ctx: Context, named: string | null, made: Made): Outcome<End> {
  const id = named ?? assumedFrom(ctx).id
  if (id === null) {
    const wallet = accountFor(ctx.ledger.db, WALLET, made)
    return { ok: true, value: { ...wallet, currency: null } }
  }
  const account = payer(ctx.ledger.db, id)
  return account.ok
    ? { ok: true, value: { id, currency: account.value.currency, made: [] } }
    : account
}

/**
 * A live account I added: what can pay, and what a transfer goes to. Never a category, nor an
 * account the app keeps.
 */
export function payer(db: Database.Database, id: string): Outcome<AccountDoc> {
  const stored = getDocument(db, 'account', id)
  if (stored === null || !isAddable(stored.doc.kind)) {
    return failure('ACCOUNT_NOT_FOUND', { accountId: id })
  }
  if (stored.doc.deletedAt !== null) return failure('ACCOUNT_DELETED', { accountId: id })
  return { ok: true, value: stored.doc }
}

/** Where money from `from` goes: a category, or another account of mine. */
export function destination(db: Database.Database, to: To, from: string, made: Made): Outcome<End> {
  if ('category' in to)
    return { ok: true, value: { ...categoryFor(db, to.category, made), currency: null } }
  if (to.account === from) return failure('TRANSFER_TO_ITSELF', { accountId: from })
  const account = payer(db, to.account)
  return account.ok
    ? { ok: true, value: { id: to.account, currency: account.value.currency, made: [] } }
    : account
}

/** The category named, as typed; nothing typed is unsorted, which the app makes. */
function categoryFor(db: Database.Database, typed: string, made: Made) {
  return typed.trim() === ''
    ? accountFor(db, UNSORTED, made)
    : namedFor(db, 'category', typed, made)
}

/**
 * The category or income source named, as typed: the one at its path, whatever its case, or a new
 * one in the same batch, mine since I named it.
 */
export function namedFor(
  db: Database.Database,
  kind: typeof INCOME | 'category',
  typed: string,
  made: Made,
): { id: string; made: AccountDoc[] } {
  const name = typed.trim()
  const path = pathFor(kind, name)
  const id = liveAccountAt(db, path)
  if (id !== undefined) return { id, made: [] }
  const account: AccountDoc = {
    type: 'account',
    id: randomUUID(),
    path,
    kind,
    currency: null,
    deletedAt: null,
    origin: { source: 'manual', ...made },
  }
  return { id: account.id, made: [account] }
}
