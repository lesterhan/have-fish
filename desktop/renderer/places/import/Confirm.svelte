<script lang="ts">
  // The one press that writes the statement's rows, held while main answers; or why not yet.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { InputOf } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'

  type Props = {
    /** What to write: the ask Statement sends import.known, byCurrency in it. */
    input: InputOf<'import.write'>
    /** Into's name, then each picked account's. */
    names: readonly string[]
    ondone: (words: string, bytes: Uint8Array<ArrayBuffer>) => void
    onrefused: (words: string) => void
    stop: string | null
    onkeep: () => void
    /** The words of each reason the import waits, in order; empty when none. */
    waits: readonly string[]
  }
  let { input, names, ondone, onrefused, stop, onkeep, waits }: Props = $props()
  let sending = $state(false)
  let importButton: Button | undefined = $state()

  async function write(): Promise<void> {
    if (sending) return
    sending = true
    const sent = input
    const sentNames = names
    const done = ondone
    const refused = onrefused
    const answer = await window.haveFish.invoke('import.write', sent)
    sending = false
    if (!answer.ok) {
      refused(wordsFor(answer))
      return
    }
    done(
      copy.imports.written(sent.file, copy.imports.accounts(sentNames), answer.value),
      sent.bytes,
    )
  }

  async function keep(): Promise<void> {
    onkeep()
    await tick()
    importButton?.focus()
  }
</script>

{#if stop !== null}
  <div class="stop">
    <p id="import-stop">{stop}</p>
    <Button aria-describedby="import-stop" onclick={keep}>{copy.imports.mixed.keep}</Button>
  </div>
{:else if waits.length > 0}
  <div class="waits">
    {#each waits as words (words)}<p>{words}</p>{/each}
  </div>
{:else}
  <Button variant="primary" aria-disabled={sending} onclick={write} bind:this={importButton}>
    {copy.imports.confirm(copy.imports.accounts(names))}
  </Button>
{/if}

<style>
  .stop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .stop p,
  .waits p {
    margin: 0;
  }
</style>
