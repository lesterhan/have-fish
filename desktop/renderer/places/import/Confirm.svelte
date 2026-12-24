<script lang="ts">
  // The one press that writes the statement's rows, held while main answers; or why not yet.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { InputOf } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'
  import type { Answer, Wait } from './preview'

  type Props = {
    /** What to write: the ask Statement sends import.known, byCurrency in it. */
    input: InputOf<'import.write'>
    /** Into's name, then each picked account's. */
    names: readonly string[]
    ondone: (words: string, bytes: Uint8Array<ArrayBuffer>) => void
    onrefused: (words: string) => void
    stop: string | null
    /** What a button under the rows answered, for this file alone. */
    onanswer: (given: Answer) => void
    /** The reasons the import waits, in order; empty when none. */
    waits: readonly Wait[]
  }
  let { input, names, ondone, onrefused, stop, onanswer, waits }: Props = $props()
  let sending = $state(false)
  let importButton: Button | undefined = $state()
  let waitButton: Button | undefined = $state()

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

  async function answer(given: Answer): Promise<void> {
    onanswer(given)
    await tick()
    const next = waits[0]
    if (next !== undefined && next.answer !== null) waitButton?.focus()
    else if (waits.length === 0) importButton?.focus()
  }
</script>

{#if stop !== null}
  <div class="stop">
    <p id="import-stop">{stop}</p>
    <Button aria-describedby="import-stop" onclick={() => void answer({ kind: 'keepNone' })}>
      {copy.imports.mixed.keep}
    </Button>
  </div>
{:else if waits.length > 0}
  <div class="waits">
    {#each waits as wait, i (wait.words)}
      {@const reply = wait.answer}
      {#if reply === null}
        <p>{wait.words}</p>
      {:else}
        {@const given = reply.given}
        <div class="wait">
          <p id={`import-wait-${i}`}>{wait.words}</p>
          <Button
            aria-describedby={`import-wait-${i}`}
            onclick={() => void answer(given)}
            bind:this={waitButton}
          >
            {reply.label}
          </Button>
        </div>
      {/if}
    {/each}
  </div>
{:else}
  <Button variant="primary" aria-disabled={sending} onclick={write} bind:this={importButton}>
    {copy.imports.confirm(copy.imports.accounts(names))}
  </Button>
{/if}

<style>
  .stop,
  .wait {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .stop p,
  .wait p,
  .waits p {
    margin: 0;
  }
</style>
