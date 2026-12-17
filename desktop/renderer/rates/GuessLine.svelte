<script lang="ts">
  // One guessed line, a sentence on its page: its rate, or a `?` for none, a caution chip that
  // becomes the input when pressed, with what it says under it. The button an older rate
  // offers comes last.
  import { tick } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import type { LeadWords } from './cards'
  import Hint from '../parts/Hint.svelte'
  import FixChip from './FixChip.svelte'
  import RateInput, { type Typing } from './RateInput.svelte'

  type Props = {
    /** The line's key: its day and currency, as `guessKey` writes it. */
    key: string
    /** Its input's name, from `guessLabel`: what its field takes. */
    label: string
    /** Its sentence and chip, whether its input shows in the chip's place, and the chip's press. */
    lead: LeadWords & { open: boolean; onfix: () => void }
    /** Why its rate was refused, if it was. */
    error: string | null
    /** Under the field: saved or how it was filled, or the older rate's words; null for none. */
    note: string | null
    typing: Typing
    /** Whether a call of the popover's waits: Use it waits with it. */
    busy: boolean
    /** Use it, when the line has an older rate to use; null hides it. */
    onuse: (() => void) | null
  }
  let { key, label, lead, error, note, typing, busy, onuse }: Props = $props()

  const id = $derived(`guess-${key}`)
  const describedby = $derived(
    [error ? `${id}-error` : '', note ? `${id}-note` : ''].filter(Boolean).join(' ') || undefined,
  )

  /** Once the cursor is in the input, it stays: shut under the cursor, it would save. */
  function keepOpen(event: FocusEvent): void {
    if (event.target instanceof HTMLInputElement) lead.onfix()
  }

  /** The chip pressed: its input shows, the cursor in it. */
  async function fix(onfix: () => void): Promise<void> {
    onfix()
    await tick()
    document.getElementById(id)?.focus()
  }
</script>

<div class="sentence" class:refused={!!error}>
  <p>
    {lead.before}
    <span data-fix onfocusin={keepOpen}>
      {#if lead.open}
        <RateInput {key} {label} {describedby} placeholder={lead.hint} {typing} /><span
          class="save"
          ><Hint
            key={copy.reports.guesses.page.save.key}
            icon="check"
            word={copy.reports.guesses.page.save.word}
            small
          /></span
        >
      {:else}
        <FixChip rate={lead.chip} label={lead.name} onfix={() => fix(lead.onfix)} />
      {/if}
    </span>{lead.after}
  </p>
  <!-- An older rate on offer is said at the sentence's size, its Use it the page's one call. -->
  {#if note}<p class="note" class:offer={onuse !== null} id={`${id}-note`}>{note}</p>{/if}
  {#if error}<p class="error" id={`${id}-error`} role="alert">{error}</p>{/if}
  {#if onuse !== null}
    <Button variant="primary" onclick={onuse} disabled={busy}>{copy.reports.fetch.use}</Button>
  {/if}
</div>

<style>
  /* The sentence and what it says under it, on the page's own edge: no box around them. */
  .sentence {
    display: grid;
    justify-items: start;
    gap: var(--space-1);
  }

  p {
    margin: 0;
  }

  /* The chip a step after the words that lead to it. */
  [data-fix] {
    margin-inline-start: var(--space-1);
  }

  /* The chip, open: its ground with its line solid in the accent, as wide as what's in it. */
  .sentence :global(input) {
    field-sizing: content;
    min-inline-size: 6ch;
    padding: var(--space-1) var(--space-2);
    border: none;
    border-block-end: calc(2 * var(--border-width)) solid var(--color-accent);
    border-radius: var(--radius-control) var(--radius-control) 0 0;
    box-shadow: inset 0 calc(-1 * var(--border-width)) 0 var(--color-accent);
    outline: none;
    background: var(--color-band);
    color: inherit;
    font: inherit;
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
  }

  /* Enter's hint by the open field, as R's sits by To: only while the field has the cursor,
     since saving on leaving it leaves no button to say so. */
  .save {
    display: none;
    margin-inline-start: var(--space-1);
  }

  [data-fix]:focus-within .save {
    display: inline;
  }

  .sentence.refused :global(input) {
    border-block-end-color: var(--color-error);
    box-shadow: inset 0 calc(-1 * var(--border-width)) 0 var(--color-error);
  }

  .note,
  .error {
    font-size: var(--text-small);
    color: var(--color-muted);
  }

  .error {
    color: var(--color-error);
  }

  .offer {
    margin-block-start: var(--space-1);
    font-size: inherit;
    color: inherit;
  }
</style>
