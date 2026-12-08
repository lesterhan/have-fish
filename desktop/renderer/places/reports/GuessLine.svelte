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
    /** Under the field: saved or how it was filled, or the older rate's words; null for none. */
    note: string | null
    /** The rate a call filled the field with, written into it as it comes; null for none. */
    filledWith: string | null
    /** How many times an undo took this line back: the field empties as it rises, in place. */
    emptied: number
    /** Whether a call of the popover's waits: Use it waits with it. */
    busy: boolean
    /** Hands the rate typed here to the popover, when the field is done with it. */
    onsave: (rate: string) => void
    /** Says the text changed, so a saved or filled note, or a refusal, goes. */
    onedit: () => void
    /** Use it, when the line has an older rate to use; null hides it. */
    onuse: (() => void) | null
  }
  let { key, field, error, note, filledWith, emptied, busy, onsave, onedit, onuse }: Props =
    $props()

  let input = $state<HTMLInputElement>()

  // Runs before the fill's: a redone day's field is emptied here, then filled, and never after.
  $effect(() => {
    if (emptied > 0 && input !== undefined) input.value = ''
  })

  // A fill's rate goes into the field once; what is typed over it after is the person's.
  $effect(() => {
    if (filledWith !== null && input !== undefined) input.value = filledWith
  })

  /** The rate as typed, read from the field. */
  function save(): void {
    onsave(input?.value ?? '')
  }
</script>

{#snippet noteText()}{note}{/snippet}

<Well>
  <Field
    id={`guess-${key}`}
    label={field.label}
    {error}
    note={note === null ? undefined : noteText}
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
