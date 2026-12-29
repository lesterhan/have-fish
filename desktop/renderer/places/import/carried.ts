// What the Import place carries for a file set up and not yet imported: its picks, and the setup
// a file dropped again opens with.

import type { CsvTable } from '@have-fish/core/csv'
import type { BankFormatDoc } from '@have-fish/core/documents'
import { copy } from '../../../copy'
import type { ListedAccount } from '../../../shared/commands'
import type { Query } from '../../ledger/query'
import { COLUMNS } from './fields'
import { type Draft, intoOf, type NoneRole, type Opened, stillOpen } from './importing'
import { asLastTime, intoName, type Recalled, recallCaughtUp, sidedStatus, unseen } from './kept'
import { wordsOf } from './words'

/** A file's picks: its draft, and Into's id, null while Into follows the only account. */
type Picks = { mapping: Draft; accountId: string | null }

/** The file open when another is dropped, with its picks; none once a file was closed. */
type Leaving = Picks & { opened: Opened | null }

/** The answers given under one file's rows, never carried to the next file. */
const ONE_FILE = ['keepNone', 'oneSide', 'mostlyIn', 'mixedFees', 'noMoney', 'movedTo'] as const

/** A column's cells trimmed, in lower case: '' while all are empty, else their one value, or
 * null. */
type Fact = string | null

/** The columns a file's picks leave unpicked, by name, each with its fact over the files read. */
type Facts = Readonly<Record<string, Fact>>

/** The facts each None answer has stood beside, by its picker. */
type Nones = Partial<Record<NoneRole, Facts>>

/** The fact of every column named `name`: readCsv lets unnamed columns repeat. */
function factOf(table: CsvTable, name: string): Fact {
  const values = new Set<string>()
  for (let at = 0; at < table.header.length; at += 1) {
    if (table.header[at] !== name) continue
    for (const row of table.rows) {
      const cell = (row.cells[at] ?? '').trim().toLowerCase()
      if (cell !== '') values.add(cell)
    }
  }
  if (values.size === 0) return ''
  if (values.size === 1) return [...values][0] ?? ''
  return null
}

/** Two facts of one column read as one: one value only where both agree. */
function joined(a: Fact, b: Fact): Fact {
  if (a === null || b === null) return null
  if (a === '') return b
  if (b === '') return a
  return a === b ? a : null
}

/** The facts of the columns `draft` leaves unpicked in `table`, each joined with `prior`'s. */
function factsOf(table: CsvTable, draft: Draft, prior: Facts = {}): Facts {
  const facts: [string, Fact][] = []
  for (const name of new Set(table.header)) {
    if (COLUMNS.some((column) => draft[column.role] === name)) continue
    const fact = factOf(table, name)
    facts.push([name, name in prior ? joined(prior[name] ?? null, fact) : fact])
  }
  return Object.fromEntries(facts)
}

/** Whether `table` holds, in a column a None answer stood beside, a value it never held there. */
function asksAgain(nones: Nones, table: CsvTable): boolean {
  return Object.values(nones).some((facts) =>
    Object.entries(facts ?? {}).some(([name, fact]) => joined(fact, factOf(table, name)) !== fact),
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
    const sides = new Map(
      (picks.mapping.sorts ?? []).map(({ word, went }) => [word.toLowerCase(), went]),
    )
    draft = sidedStatus(draft, table, status, (key) => sides.get(key) ?? null)
  }
  let fresh: string[] = []
  if (draft.direction !== undefined && draft.outWord !== undefined) {
    fresh = unseen(wordsOf(table, draft.direction, Infinity), [
      draft.outWord,
      draft.inWord,
      draft.moveWord,
      ...(picks.mapping.noMoney ?? []),
    ])
    if (fresh.length > 0) {
      delete draft.outWord
      delete draft.inWord
      delete draft.moveWord
    }
  }
  const account = intoOf(accounts, picks.accountId)
  const base =
    account !== null
      ? intoName(account)
      : picks.accountId !== null
        ? copy.imports.kept.gone
        : copy.imports.drop.prompt
  return asLastTime(
    { draft, accountId: picks.accountId, account, base, renamed: [], fresh },
    accounts,
  )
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

/** The setup a dropped file opens with: the picks held for its columns, else a saved setup. A drop
 * overtaken by a later one while it waits on the saved setups never answers. */
export function carrying(
  formats: Query<Record<string, never>, BankFormatDoc[]>,
): (
  opened: Opened,
  accounts: readonly ListedAccount[],
  leaving: Leaving,
) => Promise<Recalled | null> {
  let held: { header: readonly string[]; picks: Picks; nones: Nones }[] = []
  let recalledAs: { bytes: Uint8Array<ArrayBuffer>; picks: Picks } | null = null
  let carriedAs: { bytes: Uint8Array<ArrayBuffer>; nones: Nones } | null = null
  let drops = 0
  return async (opened, accounts, leaving) => {
    drops += 1
    const drop = drops
    const left = leaving.opened
    if (left !== null && 'table' in left) {
      const prior = recalledAs
      const picks = { mapping: leaving.mapping, accountId: leaving.accountId }
      if (prior === null || !stillOpen(left, prior.bytes) || !samePicks(picks, prior.picks)) {
        const carried = carriedAs
        const before: Nones =
          carried !== null && stillOpen(left, carried.bytes) ? carried.nones : {}
        const nones: Nones = {}
        for (const role of leaving.mapping.answeredNone ?? []) {
          nones[role] = factsOf(left.table, leaving.mapping, before[role])
        }
        held = held.filter((entry) => !sameColumns(entry.header, left.table.header))
        held.push({ header: left.table.header, picks, nones })
      }
    }
    const read = 'table' in opened ? opened : null
    if (read !== null) {
      const index = held.findIndex((entry) => sameColumns(entry.header, read.table.header))
      if (index !== -1) {
        const [entry] = held.splice(index, 1)
        if (entry !== undefined) {
          const again = asksAgain(entry.nones, read.table)
          recalledAs = null
          carriedAs = { bytes: read.bytes, nones: again ? {} : entry.nones }
          const mapping = { ...entry.picks.mapping }
          if (again) delete mapping.answeredNone
          return carriedOf({ mapping, accountId: entry.picks.accountId }, read.table, accounts)
        }
      }
    }
    const recalled = await recallCaughtUp(formats, opened, accounts)
    if (drop !== drops) return new Promise<never>(() => {})
    carriedAs = null
    recalledAs =
      recalled !== null && read !== null
        ? { bytes: read.bytes, picks: { mapping: recalled.mapping, accountId: recalled.accountId } }
        : null
    return recalled
  }
}
