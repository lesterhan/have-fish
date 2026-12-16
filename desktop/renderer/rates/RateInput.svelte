<script lang="ts">
  // A guessed line's rate input: saved on Enter or leaving it, emptied by an undo, and filled by
  // a call as its rate comes. Drawn in a Field, or in place of the page's caution chip.
  type Props = {
    /** The line's key: the input's id is `guess-<key>`. */
    key: string
    /** Its name when no label names it. */
    label?: string | undefined
    /** The ids of what is said under it. */
    describedby: string | undefined
    /** What it holds until a rate is typed; none when the label says enough. */
    placeholder?: string | undefined
    /** What a call filled it with, and how many times an undo emptied it; how it saves. */
    typing: Typing
  }
  let { key, label, describedby, placeholder, typing }: Props = $props()

  let input = $state<HTMLInputElement>()

  // Runs before the fill's: a redone day's field is emptied here, then filled, and never after.
  $effect(() => {
    if (typing.emptied > 0 && input !== undefined) input.value = ''
  })

  // A fill's rate goes into the field once; what is typed over it after is the person's.
  $effect(() => {
    if (typing.filledWith !== null && input !== undefined) input.value = typing.filledWith
  })

  /** The rate as typed, read from the field. */
  function save(): void {
    typing.onsave(input?.value ?? '')
  }
</script>

<script lang="ts" module>
  /** What a line's input is filled and emptied with, and where what's typed goes. */
  export type Typing = {
    /** The rate a call filled the field with, written into it as it comes; null for none. */
    filledWith: string | null
    /** How many times an undo took this line back: the field empties as it rises, in place. */
    emptied: number
    /** Hands the rate typed here to the popover, when the field is done with it. */
    onsave: (rate: string) => void
    /** Says the text changed, so a saved or filled note, or a refusal, goes. */
    onedit: () => void
  }
</script>

<input
  bind:this={input}
  id={`guess-${key}`}
  aria-label={label}
  aria-describedby={describedby}
  autocomplete="off"
  spellcheck="false"
  {placeholder}
  onkeydown={(event) => {
    if (event.key === 'Enter') save()
  }}
  onblur={save}
  oninput={typing.onedit}
/>
