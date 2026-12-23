// Which account each of a file's other currencies goes to: those found, and those picked.

import type { ByCurrency } from '@have-fish/core/by-currency'
import type { ListedAccount } from '../../../shared/commands'
import type { Draft } from './importing'

function withTo(draft: Draft, to: Record<string, string>): Draft {
  const next = { ...draft }
  if (Object.keys(to).length === 0) delete next.to
  else next.to = to
  return next
}

/** The draft with that currency's rows going to that account; '' for None. */
export function pickTo(
  draft: Draft,
  accounts: readonly ListedAccount[],
  currency: string,
  id: string,
): Draft {
  if (id === '') {
    const to = { ...draft.to }
    delete to[currency]
    return withTo(draft, to)
  }
  const account = accounts.find((one) => one.id === id)
  if (account === undefined || account.currency !== currency) return draft
  return { ...draft, to: { ...draft.to, [currency]: id } }
}

/** The account id picked for each currency other than held, while Currency is a column. */
export function pickedFor(draft: Draft, held: string): Map<string, string> {
  const picked = new Map<string, string>()
  if (typeof draft.currency !== 'string') return picked
  for (const [currency, id] of Object.entries(draft.to ?? {})) {
    if (currency === held) continue
    picked.set(currency, id)
  }
  return picked
}

/** The draft, each pick forgotten once its account isn't listed. */
export function listedTo(draft: Draft, accounts: readonly ListedAccount[]): Draft {
  const entries = Object.entries(draft.to ?? {})
  const kept = entries.filter(([currency, id]) => {
    const account = accounts.find((one) => one.id === id)
    return account !== undefined && account.currency === currency
  })
  if (kept.length === entries.length) return draft
  return withTo(draft, Object.fromEntries(kept))
}

/** Into's name, then each picked account's, in byCurrency's order. */
export function namesOf(
  into: ListedAccount,
  byCurrency: readonly { currency: string; accountId: string }[],
  accounts: readonly ListedAccount[],
): string[] {
  const names = [into.name]
  for (const entry of byCurrency) {
    const account = accounts.find((one) => one.id === entry.accountId)
    if (account !== undefined) names.push(account.name)
  }
  return names
}

/** The currencies other than held, as first met, when the lines hold two or more. */
export function foundIn(read: Extract<ByCurrency, { ok: true }>, held: string): string[] {
  const byLine = new Map<number, string>()
  for (const row of read.rows) byLine.set(row.line, row.currency)
  for (const [line, code] of read.readAs) byLine.set(line, code)
  const codes: string[] = []
  for (const line of [...byLine.keys()].sort((a, b) => a - b)) {
    const code = byLine.get(line)
    if (code !== undefined && !codes.includes(code)) codes.push(code)
  }
  if (codes.length <= 1) return []
  return codes.filter((code) => code !== held)
}
