// What the Import place carries for a file set up and not yet imported: its picks, and the setup
// a file dropped again opens with.

import type { CsvTable } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import type { Query } from '../../ledger/query'
import { listedTo } from './currencies'
import { type Draft, type Opened, stillOpen } from './importing'
import { type Recalled, recallCaughtUp } from './kept'
import { missingTo } from './setup'
import { pickStatus, wordsOf } from './words'

/** A file's picks: its draft, and Into's id, null while Into follows the only account. */
type Picks = { mapping: Draft; accountId: string | null }

/** The file open when another is dropped, with its picks; none once a file was closed. */
type Leaving = Picks & { opened: Opened | null }

/** The answers given under one file's rows, never carried to the next file. */
const ONE_FILE = ['keepNone', 'oneSide', 'mostlyIn', 'mixedFees', 'noMoney', 'movedTo'] as const

/** Into's account: the one picked while it is listed, else the only one listed. */
export function intoOf(
  accounts: readonly ListedAccount[],
  id: string | null,
): ListedAccount | null {
  return (
    accounts.find((account) => account.id === id) ??
    (accounts.length === 1 ? accounts[0] : undefined) ??
    null
  )
}

/** Whether two headers name the same columns, each spelt alike, in any order. */
export function sameColumns(a: readonly string[], b: readonly string[]): boolean {
  const left = [...a].sort()
  const right = [...b].sort()
  return left.length === right.length && left.every((name, at) => name === right[at])
}

/** The draft with each answer under the rows left out. */
function withoutAnswers(draft: Draft): Draft {
  const next = { ...draft }
  for (const field of ONE_FILE) delete next[field]
  return next
}

/** The picks held for a file remade for `table`, as recall answers: none of the last file's
 * answers. */
export function carriedOf(
  picks: Picks,
  table: CsvTable,
  accounts: readonly ListedAccount[],
): Recalled {
  let draft = withoutAnswers(picks.mapping)
  const status = draft.status
  if (status !== undefined) {
    draft = pickStatus(draft, table, status)
    if (draft.sorts !== undefined) {
      draft = {
        ...draft,
        sorts: draft.sorts.map(({ word }) => {
          const prior = picks.mapping.sorts?.find(
            (one) => one.word.toLowerCase() === word.toLowerCase(),
          )
          return { word, went: prior === undefined ? null : prior.went }
        }),
      }
    }
  }
  let fresh: string[] = []
  if (draft.direction !== undefined && draft.outWord !== undefined) {
    const known = [
      draft.outWord,
      draft.inWord,
      draft.moveWord,
      ...(picks.mapping.noMoney ?? []),
    ].filter((word): word is string => typeof word === 'string')
    const seen = new Set(known.map((word) => word.toLowerCase()))
    fresh = wordsOf(table, draft.direction, Infinity).filter(
      (word) => !seen.has(word.toLowerCase()),
    )
    if (fresh.length > 0) {
      delete draft.outWord
      delete draft.inWord
      delete draft.moveWord
    }
  }
  const account = intoOf(accounts, picks.accountId)
  const base =
    account !== null
      ? copy.imports.kept.into(copy.imports.accounts([account.name]))
      : picks.accountId !== null
        ? copy.imports.kept.gone
        : copy.imports.drop.prompt
  const parts = [base]
  if (fresh.length > 0) parts.push(copy.imports.kept.fresh(copy.imports.columns.direction, fresh))
  const said = parts.join('. ')
  const ask = missingTo('accounts', listedTo(draft, accounts), account)[0]?.id ?? null
  return { mapping: draft, accountId: picks.accountId, said, ask }
}

/** Whether two files' picks are alike, Into and draft, leaving out the answers under the rows. */
export function samePicks(a: Picks, b: Picks): boolean {
  const canonical = (picks: Picks) =>
    JSON.stringify(withoutAnswers(picks.mapping), (_key, value: unknown) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
      const entries = Object.entries(value as Record<string, unknown>).sort(([one], [two]) =>
        one < two ? -1 : one > two ? 1 : 0,
      )
      return Object.fromEntries(entries)
    })
  return a.accountId === b.accountId && canonical(a) === canonical(b)
}

/** The setup a dropped file opens with: the picks held for its columns, else a saved setup. */
export function carrying(
  formats: Query<Record<string, never>, BankFormatDoc[]>,
): (
  opened: Opened,
  accounts: readonly ListedAccount[],
  leaving: Leaving,
) => Promise<Recalled | null> {
  let held: { header: readonly string[]; picks: Picks }[] = []
  let recalledAs: { bytes: Uint8Array<ArrayBuffer>; picks: Picks } | null = null
  return async (opened, accounts, leaving) => {
    const left = leaving.opened
    if (left !== null && 'table' in left) {
      const prior = recalledAs
      const picks = { mapping: leaving.mapping, accountId: leaving.accountId }
      if (prior === null || !stillOpen(left, prior.bytes) || !samePicks(picks, prior.picks)) {
        held = held.filter((entry) => !sameColumns(entry.header, left.table.header))
        held.push({ header: left.table.header, picks })
      }
    }
    recalledAs = null
    const read = 'table' in opened ? opened : null
    if (read !== null) {
      const index = held.findIndex((entry) => sameColumns(entry.header, read.table.header))
      if (index !== -1) {
        const [entry] = held.splice(index, 1)
        if (entry !== undefined) return carriedOf(entry.picks, read.table, accounts)
      }
    }
    const recalled = await recallCaughtUp(formats, opened, accounts)
    if (recalled !== null && read !== null) {
      recalledAs = {
        bytes: read.bytes,
        picks: { mapping: recalled.mapping, accountId: recalled.accountId },
      }
    }
    return recalled
  }
}
