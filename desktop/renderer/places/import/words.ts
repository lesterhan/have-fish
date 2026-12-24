// The words a column holds: which ones it offers, what picking one means, and a status column's
// words to sort.

import type { CsvTable } from '@have-fish/core/csv'
import { assign, type Draft } from './importing'

/** The most different words a column can offer before it is too many to sort. */
export const MAX_WORDS = 12

const same = (word: string | null | undefined, other: string): boolean =>
  word?.toLowerCase() === other.toLowerCase()

export function wordsOf(table: CsvTable, column: string, limit = MAX_WORDS): string[] {
  const at = table.header.indexOf(column)
  if (at === -1) return []
  const words = new Map<string, string>()
  for (const row of table.rows) {
    const trimmed = (row.cells[at] ?? '').trim()
    if (trimmed === '') continue
    const key = trimmed.toLowerCase()
    if (words.has(key)) continue
    if (words.size >= limit) break
    words.set(key, trimmed)
  }
  return [...words.values()]
}

export function pickStatus(draft: Draft, table: CsvTable, column: string): Draft {
  const next = assign(draft, 'status', column)
  const words = wordsOf(table, column, MAX_WORDS + 1)
  if (words.length > MAX_WORDS) return next
  return { ...next, sorts: words.map((word) => ({ word, went: null })) }
}

export function sortStatus(draft: Draft, word: string, went: boolean): Draft {
  if (draft.sorts === undefined) return draft
  return {
    ...draft,
    sorts: draft.sorts.map((one) => (one.word === word ? { ...one, went } : one)),
  }
}

function meaningOf(
  draft: Draft,
  side: 'out' | 'in' | 'move',
  word: string,
  words: readonly string[],
): Draft {
  const next: Draft = { ...draft }
  if (side === 'move') {
    if (word === '') {
      delete next.moveWord
      return next
    }
    next.moveWord = word
    if (same(next.inWord, word)) {
      if (words.length === 2) next.inWord = null
      else delete next.inWord
    }
    return next
  }
  if (side === 'out') next.outWord = word
  else next.inWord = word
  if (same(next.moveWord, word)) {
    delete next.moveWord
  }
  if (words.length === 1 && side === 'out') {
    next.inWord = null
    return next
  }
  if (words.length === 2) {
    const otherWord = words.find((one) => one.toLowerCase() !== word.toLowerCase())
    if (otherWord !== undefined) {
      if (side === 'out') next.inWord = same(next.moveWord, otherWord) ? null : otherWord
      else next.outWord = otherWord
      return next
    }
  }
  if (side === 'out') {
    if (same(next.inWord, word)) delete next.inWord
  } else if (same(next.outWord, word)) {
    delete next.outWord
  }
  return next
}

function dropGiven(next: Draft): Draft {
  if (next.noMoney !== undefined) {
    const given = [next.outWord, next.inWord, next.moveWord]
    const kept = next.noMoney.filter((said) => !given.some((one) => same(one, said)))
    if (kept.length < next.noMoney.length) {
      if (kept.length === 0) delete next.noMoney
      else next.noMoney = kept
    }
  }
  return next
}

export function chooseWord(
  draft: Draft,
  side: 'out' | 'in' | 'move',
  word: string,
  words: readonly string[],
): Draft {
  return dropGiven(meaningOf(draft, side, word, words))
}
