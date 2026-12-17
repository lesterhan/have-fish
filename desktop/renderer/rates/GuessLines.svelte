<script lang="ts">
  // The popover's guessed lines, each a GuessLine, only the open page's shown: what a fetch
  // missed, a refused save and what a call filled stay with their line while it is hidden.
  import { tick } from 'svelte'
  import type { Guess, Missed } from '../../shared/commands'
  import { missedWords } from '../ledger/fetchRates'
  import { homeCurrency } from '../home.svelte'
  import { type CardMark, fixedAs, guessLabel, leadWords } from './cards'
  import { focusOnward } from './cursor'
  import { missedOn, offerOf, offering } from './fills'
  import { guessKey } from './guesses'
  import GuessLine from './GuessLine.svelte'
  import type { LineSaves } from './lineSaves.svelte'
  import { filledRate, type LineOutcome, noteOf, refusalOf } from './outcomes'
  import { fixingOf, showingOf, type View } from './view'

  type Props = {
    /** The guessed lines, in order: each held, and shown only on its page. */
    lines: Guess[]
    /** The keys of the lines saved here, typed or filled. */
    saved: ReadonlySet<string>
    /** Each day a fetch missed and no later one asked, each once, or null before one answered. */
    left: Missed[] | null
    /** Today, so a day of another year says its year. */
    today: string
    /** The popover's saves and the one queue they wait in. */
    saves: LineSaves
    /** A call of the popover's waits: Use it waits with it. */
    busy: boolean
    /** The popover's view: the page whose line shows, and whether its chip opened its field. */
    view: View
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
    /** The page's caution chip pressed: its line's input shows. */
    onfix: () => void
    /** Use it under a line: the older rate's days, for the popover to fetch. */
    onuse: (line: Guess, missed: readonly Missed[]) => void
  }
  let { lines, saved, left, today, saves, busy, view, forgetTyping, onfix, onuse }: Props =
    $props()

  const showing = $derived(showingOf(view))
  const fixing = $derived(fixingOf(view))

  /** A line's card's mark: fixed here as its outcome says, else missing or borrowed. */
  const markOf = (line: Guess, outcome: LineOutcome | undefined): CardMark =>
    fixedAs(outcome, undefined)?.mark ?? (line.from === null ? 'missing' : 'borrowed')

  /** A line's rate saved; while its field has the cursor, Undo then takes back the save. */
  async function saveLine(line: Guess, rate: string): Promise<void> {
    const key = guessKey(line)
    // A line the week no longer guesses may blur on its way out: it is gone, so nothing is sent.
    if (!lines.some((one) => guessKey(one) === key)) return
    if (!(await saves.save(line, rate))) return
    // Only while its field still has the cursor: Enter's save, not one a Tab or a click began.
    if (document.activeElement?.id !== `guess-${key}`) return
    forgetTyping()
    await tick()
    focusOnward(document.getElementById(`guess-${key}`))
  }
</script>

<ul hidden={showing === null}>
  {#if homeCurrency.code !== null}
    <!-- A guessed line is a rate into the home: with none, there is none to ask. -->
    {#each lines as line (guessKey(line))}
      {@const key = guessKey(line)}
      {@const missed = missedOn(line, left)}
      {@const words = missed.length === 0 ? null : missedWords(missed, today)}
      {@const label = guessLabel(line, homeCurrency.code, today)}
      {@const savedLine = saved.has(key)}
      {@const outcome = saves.outcomes[key]}
      <!-- A line's input waits for its chip, unless something already stands in it. -->
      {@const open = fixing === key || outcome !== undefined || savedLine}
      <li data-line={key} hidden={showing !== key}>
        <!-- A saved or filled line has no reason and no Use it; an older rate is a note. -->
        <GuessLine
          {key}
          {label}
          lead={{ ...leadWords(line, markOf(line, outcome), today), open, onfix }}
          error={savedLine
            ? null
            : (refusalOf(saves.outcomes[key]) ?? (offering(missed) ? null : words))}
          note={savedLine ? noteOf(saves.outcomes[key]) : offering(missed) ? words : null}
          typing={{
            filledWith: filledRate(outcome),
            emptied: saves.emptied[key] ?? 0,
            onsave: (rate) => saveLine(line, rate),
            onedit: () => saves.edit(key),
          }}
          {busy}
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

  ul[hidden],
  li[hidden] {
    display: none;
  }
</style>
