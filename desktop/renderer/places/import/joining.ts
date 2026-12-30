// Whether each row of a file is a transfer the ledger holds: the question in its row, the answers
// given under one ask, the yes or none sent with the import, what shows under the rows, and the
// transfers no row of the file can be.

import { cents, format } from '@have-fish/core/money'
import type { StatementRead, StatementRow } from '@have-fish/core/statement'
import { copy } from '../../../copy'
import type { ImportKnown, InputOf, ListedAccount, WireFailure } from '../../../shared/commands'
import { day, money } from '../../format'
import { wordsFor } from '../../ledger/refusals'
import type { Asking } from './confirming'
import type { Wait } from './preview'
import type { WithinMove } from './within'

export type JoinQuestion = {
  line: number
  name: string
  options: { id: string; words: string }[]
  chosen: string | null | undefined
  twice: string | null
}

export type Joining = {
  questions: ReadonlyMap<number, JoinQuestion>
  waiting: number[]
  joins: { line: number; id: string | null }[]
}

export type Given = { id: string | null; among: string }

export type JoinAnswers = { of: Asking | null; by: ReadonlyMap<number, Given> }

function amongOf(candidates: ImportKnown['transfers'][number]['candidates']): string {
  return candidates.map((candidate) => `${candidate.id}@${candidate.date}`).join(' ')
}

function fullAmountOf(row: StatementRow): string {
  return money(format(Math.abs(cents(row.amount))), row.currency, { code: true })
}

/** Words that tell alike ones apart: the first as they are, the nth with its number. */
function numbered(): (words: string) => string {
  const counts = new Map<string, number>()
  return (words) => {
    const n = (counts.get(words) ?? 0) + 1
    counts.set(words, n)
    return n === 1 ? words : copy.imports.joins.again(words, n)
  }
}

function movedOf(row: StatementRow): string {
  const moved =
    row.fee?.on === 'part' ? cents(row.amount) + cents(row.fee.amount) : cents(row.amount)
  return money(format(Math.abs(moved)), row.currency, { code: true })
}

export function joiningOf(
  listed: ImportKnown['transfers'] | null,
  preview: {
    result: StatementRead
    byCurrency: readonly { currency: string; accountId: string }[]
    named: ReadonlyMap<string, string>
    owed: ReadonlySet<string>
    within: readonly WithinMove[]
  } | null,
  into: ListedAccount | null,
  given: ReadonlyMap<number, Given>,
  today: string,
): Joining | null {
  if (listed === null || preview === null || into === null || !preview.result.ok) return null
  const rows = new Map(preview.result.rows.map((row) => [row.line, row]))
  const moves = new Map(preview.within.map((move) => [move.line, move]))
  const answers = new Map<number, Given>()
  const claims = new Map<string, number>()
  for (const entry of listed) {
    const answer = given.get(entry.line)
    if (answer === undefined || answer.among !== amongOf(entry.candidates)) continue
    answers.set(entry.line, answer)
    if (answer.id !== null) claims.set(answer.id, entry.line)
  }
  const questions = new Map<number, JoinQuestion>()
  const waiting: number[] = []
  const joins: { line: number; id: string | null }[] = []
  const nameOf = numbered()
  for (const entry of listed) {
    const row = rows.get(entry.line)
    if (row === undefined) continue
    const move = row.move === undefined ? undefined : moves.get(entry.line)
    if (row.move !== undefined && (move === undefined || move.chosen === null)) continue
    const reader =
      row.currency === into.currency
        ? into.id
        : preview.byCurrency.find((one) => one.currency === row.currency)?.accountId
    if (reader === undefined) continue
    const name = nameOf(
      copy.imports.joins.row(row.description, day(row.date, today), fullAmountOf(row)),
    )
    const offered = entry.candidates.filter((candidate) => {
      const owner = claims.get(candidate.id)
      return owner === undefined || owner === entry.line
    })
    if (offered.length === 0) {
      joins.push({ line: entry.line, id: null })
      continue
    }
    const incoming = cents(row.amount) > 0
    const optionOf = numbered()
    const options = offered.map((candidate) => {
      const account = preview.named.get(candidate.accountId) ?? copy.imports.joins.another
      const when = day(candidate.date, today)
      const words = incoming
        ? copy.imports.joins.from(account, when)
        : copy.imports.joins.to(account, when)
      return { id: candidate.id, words: optionOf(words) }
    })
    const answer = answers.get(entry.line)
    const chosen = answer === undefined ? undefined : answer.id
    let twice: string | null = null
    if (chosen === null) {
      const { twiceIn, twiceOut, twicePaid, twiceCharged } = copy.imports.joins
      const reached = move?.chosen ?? null
      if (reached !== null) {
        const account = preview.named.get(reached) ?? copy.imports.joins.another
        const from = preview.named.get(reader) ?? copy.imports.joins.another
        const wordsOf = preview.owed.has(reached) ? twicePaid : twiceIn
        twice = wordsOf(account, movedOf(row), from)
      } else {
        const accounts = new Set(offered.map((candidate) => candidate.accountId))
        const only = accounts.size === 1 ? [...accounts][0] : undefined
        const other =
          only === undefined ? null : (preview.named.get(only) ?? copy.imports.joins.another)
        const account = preview.named.get(reader) ?? copy.imports.joins.another
        const owed = preview.owed.has(reader)
        const wordsOf = incoming ? (owed ? twicePaid : twiceIn) : owed ? twiceCharged : twiceOut
        twice = wordsOf(account, movedOf(row), other)
      }
    }
    questions.set(entry.line, {
      line: entry.line,
      name,
      options,
      chosen,
      twice,
    })
    if (chosen === undefined) waiting.push(entry.line)
    else joins.push({ line: entry.line, id: chosen })
  }
  return { questions, waiting, joins }
}

/** Each transfer the file should hold a row of that no row's question offers at Choose or has
 * picked: in main's order, by its words. */
export function missingOf(
  due: ImportKnown['due'] | null,
  joining: Joining | null,
  preview: { named: ReadonlyMap<string, string> } | null,
  today: string,
): { id: string; words: string }[] {
  if (due === null || joining === null || preview === null) return []
  const open = new Set<string>()
  for (const question of joining.questions.values()) {
    if (question.chosen === undefined) {
      for (const option of question.options) open.add(option.id)
    } else if (question.chosen !== null) {
      open.add(question.chosen)
    }
  }
  const name = (id: string) => preview.named.get(id) ?? copy.imports.joins.another
  return due.flatMap((entry) => {
    if (open.has(entry.id)) return []
    const on = cents(entry.amount)
    const negative = on < 0
    return [
      {
        id: entry.id,
        words: (negative ? copy.imports.joins.missingOut : copy.imports.joins.missingIn)(
          name(negative ? entry.onId : entry.accountId),
          money(format(Math.abs(on)), entry.currency, { code: true }),
          name(negative ? entry.accountId : entry.onId),
          day(entry.date, today),
          name(entry.onId),
        ),
      },
    ]
  })
}

export function answersFor(
  answers: JoinAnswers,
  asking: Asking | null,
): ReadonlyMap<number, Given> {
  return answers.of === asking ? answers.by : new Map()
}

export function answeredWith(
  answers: JoinAnswers,
  asking: Asking,
  line: number,
  id: string | null,
  listed: ImportKnown['transfers'],
): JoinAnswers {
  const by = new Map(answersFor(answers, asking))
  if (id !== null) {
    for (const [other, given] of by) {
      if (other !== line && given.id === id) by.delete(other)
    }
  }
  const entry = listed.find((one) => one.line === line)
  by.set(line, { id, among: entry === undefined ? '' : amongOf(entry.candidates) })
  return { of: asking, by }
}

export function withJoins(asking: Asking, joining: Joining | null): Asking {
  if (joining === null || joining.joins.length === 0) return asking
  return { ...asking, joins: joining.joins.map((entry) => ({ ...entry })) }
}

/** The answers less `line`'s, the very answers when it has none: a Went to picked asks again. */
export function forgotten(answers: JoinAnswers, line: number): JoinAnswers {
  if (!answers.by.has(line)) return answers
  const by = new Map(answers.by)
  by.delete(line)
  return { of: answers.of, by }
}

export function underRows(
  holds: boolean,
  preview: { stop: Wait | null; waits: readonly Wait[] } | null,
  joining: Joining | null,
  answered: boolean,
): 'moves' | 'joins' | 'confirm' | null {
  if (holds) return 'moves'
  if (preview !== null && (preview.stop !== null || preview.waits.length > 0)) return 'confirm'
  if (joining === null || !answered) return null
  if (joining.waiting.length > 0) return 'joins'
  return 'confirm'
}

/** Where the cursor goes when the part it was on leaves: the first Went to or row still
 * waiting, by its picker's id, or null for the rows' list. */
export function landingOf(
  under: 'moves' | 'joins' | 'confirm' | null,
  joining: Joining | null,
  moves: readonly { line: number }[],
): string | null {
  if (under === 'moves') {
    const first = moves[0]
    return first === undefined ? null : `import-moved-${first.line}`
  }
  if (under === 'joins') {
    const first = joining?.waiting[0]
    return first === undefined ? null : `import-joined-${first}`
  }
  return null
}

/** How many rows a write joins to a transfer, a move apart, which main counts among the moves. */
export function joinedOf(sent: InputOf<'import.write'>): number {
  const moved = new Set((sent.movedTo ?? []).map((entry) => entry.line))
  return (sent.joins ?? []).filter((entry) => entry.id !== null && !moved.has(entry.line)).length
}

export function refusalOf(failure: WireFailure): string {
  if (failure.error === 'INPUT_MALFORMED' && failure.detail.path === 'joins') {
    return copy.imports.joins.changed
  }
  return wordsFor(failure)
}
