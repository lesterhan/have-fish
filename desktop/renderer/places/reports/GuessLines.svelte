<script lang="ts">
  // The popover's guessed lines, each a GuessLine: what a fetch missed, a refused save, and
  // where the cursor goes once Enter has saved one.
  import { tick } from 'svelte'
  import type { Guess, InputOf, Missed } from '../../../shared/commands'
  import { missedWords } from '../../ledger/fetchRates'
  import { homeCurrency } from '../../home.svelte'
  import GuessLine from './GuessLine.svelte'
  import type { LineSaves } from './lineSaves.svelte'
  import {
    guessKey,
    guessWords,
    missedOn,
    nextAsking,
    offerOf,
    offering,
    type LineOutcome,
  } from './report'

  type Props = {
    /** The lines shown, in order. */
    shown: Guess[]
    /** The keys of the lines saved here. */
    saved: ReadonlySet<string>
    /** What the last fetch missed, each once, or null before one has answered. */
    left: Missed[] | null
    /** Every guessed day and currency behind the amount, each once. */
    days: InputOf<'rate.fetch'>['days']
    /** Today, so a day of another year says its year. */
    today: string
    /** The popover's saves and the one queue they wait in. */
    saves: LineSaves
    /** A call of the popover's waits: Use it waits with it. */
    busy: boolean
    /** Use it under a line: the older rate's days, for the popover to fetch. */
    onuse: (line: Guess, missed: readonly Missed[]) => void
  }
  let { shown, saved, left, days, today, saves, busy, onuse }: Props = $props()

  let list: HTMLUListElement | undefined

  /** A line's refusal, if it was refused; null while it waits, is saved, or was never tried. */
  const refused = (one: LineOutcome | undefined): string | null =>
    one === undefined || typeof one === 'string' ? null : one.refused

  /** A line's rate saved, unless it is empty, already on its way or saved, or Escape closed it. */
  async function saveLine(line: Guess, rate: string): Promise<void> {
    const key = guessKey(line)
    if (!(await saves.save(line, rate))) return
    // Only while its field still has the cursor: Enter's save, not one a Tab or a click began.
    if (document.activeElement?.id !== `guess-${key}`) return
    await tick()
    const next = nextAsking(shown, saved, key)
    const at =
      next === null
        ? list?.closest('[role="dialog"]')?.querySelector<HTMLElement>('[data-done]')
        : document.getElementById(`guess-${next}`)
    at?.focus()
  }
</script>

<ul bind:this={list}>
  {#each shown as line (guessKey(line))}
    {@const key = guessKey(line)}
    {@const missed = missedOn(line, left, days)}
    {@const words = missed.length === 0 ? null : missedWords(missed, today)}
    {@const field = guessWords(line, homeCurrency.code, today)}
    {@const savedLine = saved.has(key)}
    <li>
      <!-- A saved line has no reason and no Use it; an older rate is a note. -->
      <GuessLine
        {key}
        {field}
        error={savedLine
          ? null
          : (refused(saves.outcomes[key]) ?? (offering(missed) ? null : words))}
        offer={savedLine ? null : offering(missed) ? words : null}
        saved={savedLine}
        {busy}
        onsave={(rate) => saveLine(line, rate)}
        onedit={() => saves.edit(key)}
        onuse={savedLine || offerOf(missed).length === 0 ? null : () => onuse(line, missed)}
      />
    </li>
  {/each}
</ul>

<style>
  ul {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-2);
    list-style: none;
  }

  li {
    display: grid;
    gap: var(--space-1);
  }
</style>
