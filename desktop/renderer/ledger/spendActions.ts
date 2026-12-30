// What a place can do to a spend: write one, change one, refile one, remove one. Each sends its
// command and says saved, or why not in the words its place shows. A transfer both banks' files
// hold also says in a toast what removing or moving it did to the other bank's row. No place or
// part sends a spend command itself.

import { splitCode } from '@have-fish/core/money'
import type { Bridge, InputOf, ListedTransaction, To } from '../../shared/commands'
import { todayIn } from '../format'
import { showToast } from '../parts/toast'
import { backWords, removedWords } from './joined'
import { composerWordsFor, type Field, fieldOf, spendWordsFor, wordsFor } from './refusals'
import { askSameMoney } from './sameMoney'
import { changeOf, savedValues } from './sentence'

/** Refused, with the words to show. */
export type Refused = { ok: false; words: string }

/**
 * Put away with Escape or Cancel, or by a newer question, or none was shown: nothing was saved
 * and nothing is said.
 */
export type Withdrawn = { ok: false; words: null }

export type Done = { ok: true } | Refused | Withdrawn

export function spendActions(bridge: Pick<Bridge, 'invoke'>, ask = askSameMoney) {
  /** A change `changeOf` worked out, and the row it changes: the card's chips. */
  async function edit(change: InputOf<'spend.edit'>, t: ListedTransaction): Promise<Done> {
    let saved = await bridge.invoke('spend.edit', change)
    if (!saved.ok && saved.error === 'SAME_MONEY_UNANSWERED') {
      const given = await ask(saved.detail)
      if (given === undefined) return { ok: false, words: null }
      saved = await bridge.invoke('spend.edit', { ...change, join: given })
    }
    if (!saved.ok) return { ok: false, words: spendWordsFor(saved) }
    if (t.joined !== undefined) {
      const read = await bridge.invoke('transaction.get', { ids: [t.id] })
      const after = read.ok ? read.value[0] : undefined
      const words = backWords(t, after, todayIn())
      if (words !== null) showToast(words)
    }
    return { ok: true }
  }

  return {
    /**
     * The line's spend, written. Refused, it says which part to underline. The amount as typed: a
     * code after it is sent as its currency.
     */
    async write(
      values: InputOf<'spend.write'>,
    ): Promise<{ ok: true; id: string } | (Refused & { part: Field })> {
      const sent = { ...values, ...splitCode(values.amount) }
      const written = await bridge.invoke('spend.write', sent)
      if (written.ok) return { ok: true, id: written.value.id }
      return { ok: false, part: fieldOf(written, sent.to), words: composerWordsFor(written) }
    },

    edit,

    /** R: its To picked by path, the rest as it was. A To it has already sends nothing. */
    async refile(t: ListedTransaction, typed: string, toOf: (typed: string) => To): Promise<Done> {
      const saved = savedValues(t)
      const change = saved === null ? null : changeOf(t, saved, 'to', typed, toOf)
      return change === null ? { ok: true } : edit(change, t)
    },

    async remove(id: string): Promise<{ ok: true } | Refused> {
      // Read first: the words say what main holds as it removes, not the list's copy of the row.
      const read = await bridge.invoke('transaction.get', { ids: [id] })
      const removed = await bridge.invoke('spend.remove', { id })
      if (!removed.ok) return { ok: false, words: wordsFor(removed) }
      const t = read.ok ? read.value[0] : undefined
      if (t !== undefined) {
        const words = removedWords(t)
        if (words !== null) showToast(words)
      }
      return { ok: true }
    },
  }
}

export type SpendActions = ReturnType<typeof spendActions>
