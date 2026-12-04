<script lang="ts">
  // One guessed line: its field in a Well, and the button an older rate offers.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'
  import Field from '../../parts/Field.svelte'
  import Well from '../../parts/Well.svelte'

  type Props = {
    /** The line's key: its day and currency, as `guessKey` writes it. */
    key: string
    /** What its label and placeholder say, from `guessWords`. */
    field: { label: string; hint: string }
    /** Why its rate was refused, if it was. */
    error: string | null
    /** The older rate's words, shown as the note, when there is one. */
    offer: string | null
    /** Whether the rate typed here is saved. */
    saved: boolean
    /** Whether a call of the popover's waits: Use it waits with it. */
    busy: boolean
    /** Hands the rate typed here to the popover, when the field is done with it. */
    onsave: (rate: string) => void
    /** Says the text changed, so a saved note or a refusal goes. */
    onedit: () => void
    /** Use it, when the line has an older rate to use; null hides it. */
    onuse: (() => void) | null
  }
  let { key, field, error, offer, saved, busy, onsave, onedit, onuse }: Props = $props()

  let input: HTMLInputElement | undefined

  /** The rate as typed, read from the field. */
  function save(): void {
    onsave(input?.value ?? '')
  }
</script>

{#snippet savedNote()}{copy.reports.guesses.saved}{/snippet}
{#snippet offerNote()}{offer}{/snippet}

<Well>
  <Field
    id={`guess-${key}`}
    label={field.label}
    {error}
    note={saved ? savedNote : offer === null ? undefined : offerNote}
    figures
  >
    {#snippet children(describedby)}
      <input
        bind:this={input}
        id={`guess-${key}`}
        aria-describedby={describedby}
        autocomplete="off"
        spellcheck="false"
        placeholder={field.hint}
        onkeydown={(event) => {
          if (event.key === 'Enter') save()
        }}
        onblur={save}
        oninput={onedit}
      />
    {/snippet}
  </Field>
  {#if onuse !== null}
    <Button onclick={onuse} disabled={busy}>{copy.reports.fetch.use}</Button>
  {/if}
</Well>
