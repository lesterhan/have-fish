<script lang="ts">
  // The popover's guessed lines, each a GuessLine: what a fetch missed, a refused save, what a
  // call filled, and where the cursor goes: the first field at the start, the next line still
  // asking once Enter has saved one, and the first still asking once a call has filled some.
  import { onMount, tick } from 'svelte'
  import type { Guess, InputOf, Missed } from '../../../shared/commands'
  import { missedWords } from '../../ledger/fetchRates'
  import { homeCurrency } from '../../home.svelte'
  import GuessLine from './GuessLine.svelte'
  import type { LineSaves } from './lineSaves.svelte'
  import {
    type DayLine,
    type Fills,
    filledRate,
    guessKey,
    guessWords,
    missedOn,
    nextAsking,
    noteOf,
    offerOf,
    offering,
    refusalOf,
    unsavedLines,
  } from './report'

  type Props = {
    /** The lines shown, in order. */
    shown: DayLine[]
    /** The keys of the lines saved here, typed or filled. */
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

  // The first field takes the cursor, so Enter writes without a click.
  onMount(() => {
    list?.querySelector<HTMLInputElement>('input')?.focus()
  })

  /** The cursor on a line's field, or on Done when there is no line. */
  function focusOn(key: string | null): void {
    const at =
      key === null
        ? list?.closest('[role="dialog"]')?.querySelector<HTMLElement>('[data-done]')
        : document.getElementById(`guess-${key}`)
    at?.focus()
  }

  /** What a line's field holds, as typed; '' when it holds nothing or isn't drawn. */
  export function typed(key: string): string {
    const input = document.getElementById(`guess-${key}`)
    return input instanceof HTMLInputElement ? input.value : ''
  }

  /** The first line still asking, or Done when every line is saved, takes the cursor. */
  function focusFirstAsking(): void {
    const [first] = unsavedLines(shown, saved)
    focusOn(first === undefined ? null : guessKey(first))
  }

  /** A call came through: its fills land, its refusals go, then the first line still asking. */
  export async function settle(fills: Fills): Promise<void> {
    saves.fill(fills, (key) => typed(key) === '')
    saves.clearRefusals()
    await tick()
    focusFirstAsking()
  }

  /** An undo took lines back: the first still asking takes the cursor, unless the dialog has it. */
  export async function followed(): Promise<void> {
    await tick()
    const dialog = list?.closest('[role="dialog"]')
    if (dialog?.contains(document.activeElement) === true) return
    focusFirstAsking()
  }

  /** A line's rate saved, then, after Enter, the cursor on the next line still asking or Done. */
  async function saveLine(line: DayLine, rate: string): Promise<void> {
    const key = guessKey(line)
    // A line a split merged away may blur on its way out: it is gone, so nothing is sent for it.
    if (!shown.some((one) => guessKey(one) === key)) return
    if (!(await saves.save(line, rate))) return
    // Only while its field still has the cursor: Enter's save, not one a Tab or a click began.
    if (document.activeElement?.id !== `guess-${key}`) return
    await tick()
    focusOn(nextAsking(shown, saved, key))
  }
</script>

<ul bind:this={list}>
  {#if homeCurrency.code !== null}
    <!-- A guessed line is a rate into the home: with none, there is none to ask. -->
    {#each shown as line (guessKey(line))}
      {@const key = guessKey(line)}
      {@const missed = missedOn(line, left, days)}
      {@const words = missed.length === 0 ? null : missedWords(missed, today)}
      {@const field = guessWords(line, homeCurrency.code, today)}
      {@const savedLine = saved.has(key)}
      <li>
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
