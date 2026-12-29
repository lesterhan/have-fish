<script lang="ts">
  // The one press that writes the statement's rows, held while main answers; or why not yet.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { InputOf } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'
  import { type Answer, askOf, type Wait } from './preview'
  import { pickerOf, type PickerName } from './setup'

  type Props = {
    /** What to write: the ask sent to import.known, byCurrency in it, and where each move went. */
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
    /** The other currencies still waiting for an account. */
    waiting: readonly string[]
    onsetup: (id: string) => void
  }
  let {
    input,
    names,
    ondone,
    onrefused,
    stop,
    onanswer,
    waits,
    waiting,
    onsetup,
  }: Props = $props()
  let sending = $state(false)
  let importButton: Button | undefined = $state()
  let words: HTMLParagraphElement | undefined = $state()
  let quiet: HTMLParagraphElement | undefined = $state()
  const ask = $derived(askOf(stop, waits))
  const reasons = $derived(stop === null ? waits : [stop])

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
    if (ask !== null) words?.focus()
    else if (reasons.length > 0) quiet?.focus()
    else importButton?.focus()
  }
</script>

{#snippet goTo(picker: PickerName)}
  <Button data-swap onclick={() => onsetup(picker.id)}>
    {copy.imports.rows.goTo(picker.label)}
  </Button>
{/snippet}

{#snippet answerRow(
  wait: Wait,
  id: string,
  reply: { label: string; given: Answer },
  picker: PickerName,
)}
  <div class="wait">
    <p id={id} tabindex="-1" bind:this={words}>{wait.words}</p>
    <Button aria-describedby={id} onclick={(event) => void answer(event, reply.given)}>
      {reply.label}
    </Button>
    {@render goTo(picker)}
  </div>
{/snippet}

{#if reasons.length > 0}
  <div class="waits">
    {#each reasons as wait, i (wait.words)}
      {@const reply = wait.answer}
      {#if wait.inFile}
        <div class="wait">
          <p tabindex="-1" bind:this={quiet}>{wait.words}</p>
        </div>
      {:else}
        {@const picker = pickerOf(wait, waiting)}
        {#if wait === ask && reply !== null}
          {@render answerRow(
            wait,
            stop !== null ? 'import-stop' : `import-wait-${i}`,
            reply,
            picker,
          )}
        {:else}
          <div class="wait">
            <p tabindex="-1" bind:this={quiet}>{wait.words}</p>
            {@render goTo(picker)}
          </div>
        {/if}
      {/if}
    {/each}
  </div>
{:else}
  <div class="confirm">
    <Button
      variant="primary"
      aria-disabled={sending}
      onclick={(event) => void write(event)}
      bind:this={importButton}
    >
      {copy.imports.confirm(copy.imports.accounts(names))}
    </Button>
  </div>
{/if}

<style>
  .confirm {
    display: flex;
    justify-content: flex-end;
  }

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
