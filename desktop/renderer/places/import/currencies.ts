// Which account each of a file's other currencies goes to: those found, and those picked.

import type { ByCurrency } from '@have-fish/core/by-currency'
import type { ListedAccount } from '../../../shared/commands'
import type { Draft } from './importing'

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
    const next = { ...draft }
    if (Object.keys(to).length === 0) delete next.to
    else next.to = to
    return next
  }
  const account = accounts.find((one) => one.id === id)
  if (account === undefined || account.currency !== currency) return draft
  return { ...draft, to: { ...draft.to, [currency]: id } }
}

/** The accounts picked for currencies other than held, each one listed and holding its code. */
export function pickedFor(
  draft: Draft,
  accounts: readonly ListedAccount[],
  held: string,
): Map<string, ListedAccount> {
  const picked = new Map<string, ListedAccount>()
  if (typeof draft.currency !== 'string') return picked
  for (const [currency, id] of Object.entries(draft.to ?? {})) {
    if (currency === held) continue
    const account = accounts.find((one) => one.id === id)
    if (account === undefined || account.currency !== currency) continue
    picked.set(currency, account)
  }
  return picked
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
