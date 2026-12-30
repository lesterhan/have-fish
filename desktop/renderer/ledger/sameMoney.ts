// The window's question before a sort joins a row another file already holds: who hears it, and
// its words.

import type { FailureDetails } from '@have-fish/core/outcome'
import { copy } from '../../copy'
import { day, money } from '../format'

/** The detail of SAME_MONEY_UNANSWERED as the wire carries it. */
export type SameMoneyAsk = FailureDetails['SAME_MONEY_UNANSWERED']

/**
 * The row picked, null for No, keep both, or undefined for Escape, Cancel, a newer question put
 * in its place, or no question shown.
 */
export type Answer = string | null | undefined

export type SameMoneyWords = {
  title: string
  lead: string
  choices: { id: string; label: string }[]
  no: string
  twice: string
}

type Listener = (ask: SameMoneyAsk, answer: (given: Answer) => void) => void

const listeners = new Set<Listener>()
let waiting: ((given: Answer) => void) | null = null

/** Whether a question waits for an answer. */
export function asking(): boolean {
  return waiting !== null
}

/** While a question waits, stops the key from reaching any other listener. */
export function standDown(event: Pick<KeyboardEvent, 'stopImmediatePropagation'>): void {
  if (asking()) event.stopImmediatePropagation()
}

/** Hears each question until the caller stops it: returns what stops hearing. */
export function onSameMoney(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Puts the question to whoever listens, first answering one still waiting undefined; undefined
 * when none listens. */
export function askSameMoney(ask: SameMoneyAsk): Promise<Answer> {
  if (listeners.size === 0) return Promise.resolve(undefined)
  waiting?.(undefined)
  return new Promise((resolve) => {
    let answered = false
    const answer = (given: Answer) => {
      if (answered) return
      answered = true
      waiting = null
      resolve(given)
    }
    waiting = answer
    for (const listener of listeners) listener(ask, answer)
  })
}

/** The question's words, with amounts through money() and days through day(). */
export function sameMoneyWords(
  ask: SameMoneyAsk,
  account: { name: string; owes: boolean },
  today: string,
): SameMoneyWords {
  const amount = money(ask.amount, ask.currency, { code: true })
  const name = account.name
  return {
    title: copy.spends.same.title(name),
    lead: account.owes
      ? copy.spends.same.leadPaid(name, amount, ask.rows.length)
      : copy.spends.same.lead(name, amount, ask.rows.length),
    choices: ask.rows.map((row) => ({
      id: row.id,
      label: copy.spends.same.yes(day(row.date, today), row.description, row.inside),
    })),
    no: copy.spends.same.no,
    twice: account.owes
      ? copy.spends.same.twicePaid(name, amount)
      : copy.spends.same.twiceIn(name, amount),
  }
}
