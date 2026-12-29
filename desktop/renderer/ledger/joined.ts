// What the Ledger says of a transfer both banks' files hold: where it arrived, what removing it
// took off, and which bank's row an edit brought back. Words only; the window shows them.

import { nameOf } from '@have-fish/core/account-path'
import { copy } from '../../copy'
import type { ListedTransaction } from '../../shared/commands'
import { day, money } from '../format'

export function arrivalsOf(t: ListedTransaction, today: string): string[] {
  return (t.joined ?? []).map((entry) => {
    const name = nameOf(entry.path)
    const when = day(entry.date, today)
    return entry.path === t.fromPath
      ? copy.spends.joined.left(name, when)
      : copy.spends.joined.arrived(name, when)
  })
}

export function removedWords(t: ListedTransaction): string | null {
  if (t.joined === undefined || t.simple === null || t.fromPath === null || t.toPath === null) {
    return null
  }
  const amount = money(t.simple.amount, t.simple.currency, { code: true })
  return copy.spends.joined.removed(amount, nameOf(t.fromPath), nameOf(t.toPath))
}

export function backWords(
  before: ListedTransaction,
  after: ListedTransaction | undefined,
  today: string,
): string | null {
  if (after === undefined) return null
  const kept = new Set((after.joined ?? []).map((entry) => entry.path))
  const lines: string[] = []
  for (const entry of before.joined ?? []) {
    if (kept.has(entry.path)) continue
    const leg = before.legs.find((one) => one.path === entry.path)
    if (leg === undefined) continue
    const amount = money(leg.amount.replace(/^-/, ''), leg.currency, { code: true })
    lines.push(copy.spends.joined.back(nameOf(entry.path), amount, day(entry.date, today)))
  }
  return lines.length === 0 ? null : lines.join(' ')
}
