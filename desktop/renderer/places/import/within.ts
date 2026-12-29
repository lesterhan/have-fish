// Each move within one currency in a file: the accounts it may have gone to, and the one picked;
// and each account's name, for the accounts the rows' questions name.

import { owes } from '@have-fish/core/account-kind'
import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import { day, money } from '../../format'
import type { Draft } from './importing'
import type { previewOf, Wait } from './preview'
import type { Reading } from './suggest'

export type WithinMove = {
  line: number
  date: string
  /** What left the account, above zero, as the row's Out column shows it. */
  amount: string
  description: string
  currency: string
  options: { id: string; name: string }[]
  chosen: string | null
}

export type Within = {
  within: WithinMove[]
  movedTo: { line: number; accountId: string }[]
  unread: boolean
  /** Every account's name by its id, for what a row's question names. */
  named: ReadonlyMap<string, string>
  /** Every account passed that is owed on (a card or a loan), for the words a row's No says. */
  owed: ReadonlySet<string>
}

/** The moves within one currency of a readable preview, with the accounts each may have gone to. */
export function withinOf<P extends NonNullable<ReturnType<typeof previewOf>>>(
  preview: P | null,
  draft: Draft,
  into: ListedAccount | null,
  accounts: readonly ListedAccount[],
): (P & Within) | null {
  if (preview === null || into === null) return null
  const unread = preview.mapping.paid === undefined
  const rows = preview.result.ok ? [...preview.result.rows].sort((a, b) => a.line - b.line) : []
  const within: WithinMove[] = []
  for (const row of rows) {
    if (row.move === undefined || row.move.currency !== row.currency) continue
    const reader =
      row.currency === into.currency
        ? into.id
        : preview.byCurrency.find((entry) => entry.currency === row.currency)?.accountId
    if (reader === undefined) continue
    const options = accounts
      .filter((account) => account.currency === row.currency && account.id !== reader)
      .map(({ id, name }) => ({ id, name }))
    const picked = draft.movedTo?.[row.line] ?? null
    const chosen = picked !== null && options.some((option) => option.id === picked) ? picked : null
    within.push({
      line: row.line,
      date: row.date,
      amount: row.amount.startsWith('-') ? row.amount.slice(1) : row.amount,
      description: row.description,
      currency: row.currency,
      options,
      chosen,
    })
  }
  const movedTo = unread
    ? []
    : within.flatMap((move) =>
        move.chosen === null ? [] : [{ line: move.line, accountId: move.chosen }],
      )
  const named = new Map(accounts.map((account) => [account.id, account.name]))
  const owed = new Set(
    accounts.filter((account) => owes(account.kind)).map((account) => account.id),
  )
  return { ...preview, within, movedTo, unread, named, owed }
}

/** withinOf, answering its last answer again while the reading is the same object. */
export function keepingWithin(): (
  reading: Reading,
  into: ListedAccount | null,
  accounts: readonly ListedAccount[],
) => (NonNullable<Reading['preview']> & Within) | null {
  let last: { reading: Reading; answer: (NonNullable<Reading['preview']> & Within) | null } | null =
    null
  return (reading, into, accounts) => {
    const prior = last
    if (prior !== null && prior.reading === reading) return prior.answer
    const answer = withinOf(reading.preview, reading.draft, into, accounts)
    last = { reading, answer }
    return answer
  }
}

/** What a picker is called aloud: the day, the amount that left and the description. */
export function moveName(move: WithinMove, today: string): string {
  return copy.imports.moves.row(
    move.description,
    day(move.date, today),
    money(move.amount, move.currency, { code: true }),
  )
}

/** The moves still shown: within less the lines main knows; all while it hasn't answered. */
export function shownOf(
  within: readonly WithinMove[],
  lines: ReadonlySet<number> | null,
): WithinMove[] {
  return lines === null ? [...within] : within.filter((move) => !lines.has(move.line))
}

/** The moves still to place, in line order: all shown while unread, else those unchosen. */
export function waitingOf(shown: readonly WithinMove[], unread: boolean): WithinMove[] {
  return unread ? [...shown] : shown.filter((move) => move.chosen === null)
}

/** Whether waiting moves hold Import in Moves' line, where the button would be. */
export function holdsImport(
  preview: { stop: Wait | null; waits: readonly Wait[] } | null,
  waiting: readonly WithinMove[],
): boolean {
  if (preview === null || preview.stop !== null || preview.waits.length > 0) return false
  return waiting.length > 0
}
