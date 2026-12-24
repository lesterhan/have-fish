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
    stop: Wait | null
    /** What a button under the rows answered, for this file alone. */
    onanswer: (given: Answer) => void
    /** The reasons the import waits, in order; empty when none. */
    waits: readonly Wait[]
  }
  let { input, names, ondone, onrefused, stop, onanswer, waits }: Props = $props()
  let sending = $state(false)
  let importButton: Button | undefined = $state()
  let stopWords: HTMLParagraphElement | undefined = $state()
  let waitWords: HTMLParagraphElement | undefined = $state()

  async function write(event: MouseEvent): Promise<void> {
    if (event.detail > 1 || sending) return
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

  async function answer(event: MouseEvent, given: Answer): Promise<void> {
    if (event.detail > 1) return
    onanswer(given)
    await tick()
    if (stop !== null) stopWords?.focus()
    else if (waits[0] !== undefined && waits[0].answer !== null) waitWords?.focus()
    else if (waits.length === 0) importButton?.focus()
  }
</script>

{#if stop !== null}
  {@const reply = stop.answer}
  {#if reply !== null}
    {@const given = reply.given}
    <div class="wait">
      <p id="import-stop" tabindex="-1" bind:this={stopWords}>{stop.words}</p>
      <Button aria-describedby="import-stop" onclick={(event) => void answer(event, given)}>
        {reply.label}
      </Button>
    </div>
  {/if}
{:else if waits.length > 0}
  <div class="waits">
    {#each waits as wait, i (wait.words)}
      {@const reply = wait.answer}
      {#if reply === null}
        <p>{wait.words}</p>
      {:else}
        {@const given = reply.given}
        <div class="wait">
          <p id={`import-wait-${i}`} tabindex="-1" bind:this={waitWords}>{wait.words}</p>
          <Button
            aria-describedby={`import-wait-${i}`}
            onclick={(event) => void answer(event, given)}
          >
            {reply.label}
          </Button>
        </div>
      {/if}
    {/each}
  </div>
{:else}
  <Button
    variant="primary"
    aria-disabled={sending}
    onclick={(event) => void write(event)}
    bind:this={importButton}
  >
    {copy.imports.confirm(copy.imports.accounts(names))}
  </Button>
{/if}

<style>
  .wait {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .wait p,
  .waits p {
    margin: 0;
  }
</style>
