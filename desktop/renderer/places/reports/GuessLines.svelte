<script lang="ts">
  // The popover's guessed lines, each a GuessLine: what a fetch missed, a refused save, what a
  // call filled, and the first field's cursor; a line Enter saved is handed back to the popover.
  import { onMount } from 'svelte'
  import type { Guess, Missed } from '../../../shared/commands'
  import { missedWords } from '../../ledger/fetchRates'
  import { homeCurrency } from '../../home.svelte'
  import GuessLine from './GuessLine.svelte'
  import type { LineSaves } from './lineSaves.svelte'
  import {
    filledRate,
    guessKey,
    guessWords,
    missedOn,
    noteOf,
    offerOf,
    offering,
    refusalOf,
  } from './report'

  type Props = {
    /** The lines shown, in order. */
    shown: Guess[]
    /** The keys of the lines saved here, typed or filled. */
    saved: ReadonlySet<string>
    /** What the last fetch missed, each once, or null before one has answered. */
    left: Missed[] | null
    /** Today, so a day of another year says its year. */
    today: string
    /** The popover's saves and the one queue they wait in. */
    saves: LineSaves
    /** A call of the popover's waits: Use it waits with it. */
    busy: boolean
    /** A line Enter saved, while its field had the cursor. */
    onentered: (key: string) => void
    /** Use it under a line: the older rate's days, for the popover to fetch. */
    onuse: (line: Guess, missed: readonly Missed[]) => void
  }
  let { shown, saved, left, today, saves, busy, onentered, onuse }: Props = $props()

  let list: HTMLUListElement | undefined

  // The first field takes the cursor, so Enter writes without a click.
  onMount(() => {
    list?.querySelector<HTMLInputElement>('input')?.focus()
  })

  /** A line's rate saved by Enter, then handed back so the popover moves the cursor. */
  async function saveLine(line: Guess, rate: string): Promise<void> {
    const key = guessKey(line)
    // A line the week no longer guesses may blur on its way out: it is gone, so nothing is sent.
    if (!shown.some((one) => guessKey(one) === key)) return
    if (!(await saves.save(line, rate))) return
    // Only while its field still has the cursor: Enter's save, not one a Tab or a click began.
    if (document.activeElement?.id !== `guess-${key}`) return
    onentered(key)
  }
</script>

<ul bind:this={list}>
  {#if homeCurrency.code !== null}
    <!-- A guessed line is a rate into the home: with none, there is none to ask. -->
    {#each shown as line (guessKey(line))}
      {@const key = guessKey(line)}
      {@const missed = missedOn(line, left)}
      {@const words = missed.length === 0 ? null : missedWords(missed, today)}
      {@const field = guessWords(line, homeCurrency.code, today)}
      {@const savedLine = saved.has(key)}
      <li data-line={key}>
        <!-- A saved or filled line has no reason and no Use it; an older rate is a note. -->
        <GuessLine
          {key}
          {field}
          error={savedLine
            ? null
            : (refusalOf(saves.outcomes[key]) ?? (offering(missed) ? null : words))}
          note={savedLine ? noteOf(saves.outcomes[key]) : offering(missed) ? words : null}
          filledWith={filledRate(saves.outcomes[key])}
          emptied={saves.emptied[key] ?? 0}
          {busy}
          onsave={(rate) => saveLine(line, rate)}
          onedit={() => saves.edit(key)}
          onuse={savedLine || offerOf(missed).length === 0 ? null : () => onuse(line, missed)}
        />
      </li>
    {/each}
  {/if}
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
