<script lang="ts">
  // The rows' screen: the accounts written into, Change setup, the rows and the confirm that writes
  // them, with main's answer of which rows it holds already.
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Button from '../../parts/Button.svelte'
  import Confirm from './Confirm.svelte'
  import { askingOf, confirmingOf, keepingAsk, nothingNewOf, withMovedTo } from './confirming'
  import { knownQuery, linesFor } from './known'
  import MovePicker from './MovePicker.svelte'
  import Moves from './Moves.svelte'
  import Preview from './Preview.svelte'
  import type { Answer } from './preview'
  import type { Reading } from './suggest'
  import { holdsImport, shownOf, type Within } from './within'

  type PreviewData = NonNullable<Reading['preview']> & Within

  type Props = {
    /** The place hidden, or an import open over the statement: nothing is asked. */
    hidden: boolean
    /** Which screen Statement shows: the rows' screen only when not the setup. */
    screen: 'setup' | 'rows' | 'kept'
    preview: PreviewData | null
    picked: ListedAccount | null
    names: readonly string[]
    onanswer: (given: Answer) => void
    onsetup: (id: string) => void
    ondone: (words: string, bytes: Uint8Array<ArrayBuffer>) => void
    onrefused: (words: string) => void
  }
  let { hidden, screen, preview, picked, names, onanswer, onsetup, ondone, onrefused }: Props =
    $props()

  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let rowsView: Preview | undefined

  const pickedId = $derived(picked?.id ?? null)
  const known = knownQuery(window.haveFish)
  $effect(() => known.start())

  const keepAsk = keepingAsk()
  const asking = $derived(keepAsk(askingOf(preview, pickedId)))
  $effect(() => {
    if (asking !== null) known.set(asking)
  })
  $effect(() => known.show(!hidden && asking !== null))
  const lines = $derived(linesFor($known.value, asking))
  const shown = $derived(shownOf(preview?.within ?? [], lines))
  const nothing = $derived(nothingNewOf(preview, lines))
  const holds = $derived(holdsImport(preview, shown, preview?.unread ?? false))
  const unanswered = $derived(
    preview?.unread === true ? shown : shown.filter((move) => move.chosen === null),
  )
  const confirming = $derived(
    confirmingOf(withMovedTo(asking, preview?.movedTo ?? []), picked, nothing),
  )

  /** Puts the cursor on the rows' list, as showRows does. */
  export function focus(): void {
    rowsView?.focus()
  }

  /** Whether the rows hold nothing new: Esc puts the preview away only then. */
  export function nothingNew(): boolean {
    return nothing
  }

  const lineOf = (accounts: readonly string[]) =>
    screen === 'kept'
      ? copy.imports.kept.into(copy.imports.accounts(accounts))
      : copy.imports.rows.into(copy.imports.accounts(accounts))
  const bar = $derived(
    preview === null || preview.suggested.length === 0
      ? lineOf(names)
      : `${lineOf(preview.own)}. ${copy.imports.rows.suggested(preview.suggested)}`,
  )
</script>

{#snippet asked(line: number)}
  {@const move = shown.find((one) => one.line === line)}
  {#if move !== undefined}
    <MovePicker {move} {onanswer} />
  {/if}
{/snippet}

<div class="rows-screen" hidden={screen === 'setup'}>
  <div class="bar">
    <p>{bar}</p>
    <Button data-swap onclick={() => onsetup('import-account')}>
      {copy.imports.rows.change}
    </Button>
  </div>
  {#if preview !== null}
    {#if screen !== 'setup'}
      <Preview
        bind:this={rowsView}
        file={preview.file}
        result={preview.result}
        held={preview.held}
        known={lines}
        written={preview.written}
        movesWaiting={preview.movesWaiting}
        readAs={preview.readAs}
        paidRead={preview.mapping.paid !== undefined}
        {...(preview.unread ? {} : { asked })}
      />
      {#if unanswered.length > 0}
        <Moves
          waiting={unanswered.length}
          first={unanswered[0]?.line ?? null}
          unread={preview.unread}
          {onsetup}
        />
      {/if}
    {/if}
    {#if confirming !== null && !holds}
      <Confirm
        input={confirming.asking}
        {names}
        {ondone}
        {onrefused}
        stop={preview.stop}
        waits={preview.waits}
        waiting={preview.waiting}
        {onanswer}
        {onsetup}
      />
    {/if}
  {/if}
</div>

<style>
  .rows-screen {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(min-content, 1fr) auto auto;
    gap: var(--space-4);
  }

  .rows-screen[hidden] {
    display: none;
  }

  .bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .bar p {
    margin: 0;
  }
</style>
