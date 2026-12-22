<script lang="ts">
  // A button a bank statement lands on: a drop, Enter or a click picks one file and hands its
  // name and text up.
  import Icon from '../../parts/Icon.svelte'
  import Keys from '../../parts/Keys.svelte'

  type Props = {
    /** The prompt, or the reason the last file was refused. */
    words: string
    /** Whether `words` is a refusal's. */
    refused?: boolean
    onfile: (name: string, text: string) => void
  }
  let { words, refused = false, onfile }: Props = $props()

  let button: HTMLButtonElement | undefined = $state()
  let picker: HTMLInputElement | undefined

  export function focus() {
    button?.focus()
  }

  async function hand(file: File | undefined) {
    if (file === undefined) return
    onfile(file.name, await file.text())
  }

  function chose(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    void hand(file)
  }

  function dropped(event: DragEvent) {
    event.preventDefault()
    void hand(event.dataTransfer?.files[0])
  }
</script>

<button
  bind:this={button}
  type="button"
  class="drop"
  class:refused
  aria-keyshortcuts="Enter"
  onclick={() => picker?.click()}
  ondragover={(event) => event.preventDefault()}
  ondrop={dropped}
>
  <Icon name="file-type-csv" size={24} />
  <span class="words">{words}</span>
  <Keys key="Enter" />
</button>
<input bind:this={picker} type="file" accept=".csv" hidden onchange={chose} />

<style>
  .drop {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-4);
    border: var(--border-width) dashed var(--color-rule);
    border-radius: var(--radius-card);
    color: var(--color-text);
    background: var(--color-background);
    font: inherit;
    cursor: pointer;
  }

  .drop:hover,
  .drop:focus-visible {
    border-color: var(--color-accent);
  }

  .drop:focus-visible {
    outline: none;
    box-shadow: var(--shadow-compose);
  }

  .drop.refused {
    border-color: var(--color-error);
    color: var(--color-error);
  }

  .words {
    font-size: var(--text-sentence);
  }
</style>
