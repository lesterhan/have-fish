<script lang="ts">
  // One guessed line. A borrowed one is a sentence on its page, its rate a caution chip that
  // becomes the input when pressed, with what it says under it; any other, a Field in a Well.
  // The button an older rate offers comes last.
  import { tick } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import Field from '../parts/Field.svelte'
  import Well from '../parts/Well.svelte'
  import FixChip from './FixChip.svelte'
  import RateInput, { type Typing } from './RateInput.svelte'

  type Props = {
    /** The line's key: its day and currency, as `guessKey` writes it. */
    key: string
    /** What its label and placeholder say, from `guessWords`. */
    field: { label: string; hint: string }
    /** A borrowed line's sentence, its rate, whether its input shows, and the chip's press. */
    lead: { words: string; rate: string; open: boolean; onfix: () => void } | null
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
  let { key, field, lead, error, note, typing, busy, onuse }: Props = $props()

  const id = $derived(`guess-${key}`)
  const describedby = $derived(
    [error ? `${id}-error` : '', note ? `${id}-note` : ''].filter(Boolean).join(' ') || undefined,
  )

  /** The chip pressed: its input shows, the cursor in it. */
  async function fix(onfix: () => void): Promise<void> {
    onfix()
    await tick()
    document.getElementById(id)?.focus()
  }
</script>

{#snippet noteText()}{note}{/snippet}

{#if lead !== null}
  <div class="sentence" class:refused={!!error}>
    <p>
      {lead.words}
      <span data-fix>
        {#if lead.open}
          <RateInput {key} label={field.label} {describedby} placeholder={lead.rate} {typing} />
        {:else}
          <FixChip
            rate={lead.rate}
            label={copy.reports.guesses.page.fix(lead.rate)}
            onfix={() => fix(lead.onfix)}
          />
        {/if}
      </span>
    </p>
    {#if note}<p class="note" id={`${id}-note`}>{note}</p>{/if}
    {#if error}<p class="error" id={`${id}-error`} role="alert">{error}</p>{/if}
    {#if onuse !== null}
      <Button onclick={onuse} disabled={busy}>{copy.reports.fetch.use}</Button>
    {/if}
  </div>
{:else}
  <Well>
    <Field {id} label={field.label} {error} note={note === null ? undefined : noteText} figures>
      {#snippet children(describedby)}
        <RateInput {key} {describedby} placeholder={field.hint} {typing} />
      {/snippet}
    </Field>
    {#if onuse !== null}
      <Button onclick={onuse} disabled={busy}>{copy.reports.fetch.use}</Button>
    {/if}
  </Well>
{/if}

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
</style>
