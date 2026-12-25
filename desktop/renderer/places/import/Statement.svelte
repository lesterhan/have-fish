<script lang="ts">
  // The statement being read: its setup, then its rows and the confirm that writes them; while
  // none is being read, what the place shows under the drop target.
  import { tick, type Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Button from '../../parts/Button.svelte'
  import Beside from './Beside.svelte'
  import Confirm from './Confirm.svelte'
  import { askingOf, confirmingOf, nothingNewOf } from './confirming'
  import { listedTo, namesOf } from './currencies'
  import DropTarget from './DropTarget.svelte'
  import { knownQuery, linesFor } from './known'
  import {
    asLiability,
    type Draft,
    importable,
    openFile,
    type Opened,
    refusalWords,
    stillOpen,
  } from './importing'
  import Preview from './Preview.svelte'
  import { type Answer, answered, previewOf } from './preview'
  import { holdRepeats } from './repeat'
  import Setup from './Setup.svelte'

  type Props = {
    /** The ledger's lists: its accounts to import into. */
    ledger: LedgerStore
    /** A write refused: its words, for the place's notice. */
    onrefused: (words: string) => void
    /** What the place shows under the drop target until a file is read: none, or one refused. */
    idle: Snippet
    /** The place hidden, or an import open over the statement: nothing is asked. */
    hidden: boolean
    /** The file being read, for the place's title. */
    file?: string | null
  }
  let { ledger, onrefused, idle, hidden, file = $bindable(null) }: Props = $props()

  let opened = $state<Opened | null>(null)
  let accountId = $state<string | null>(null)
  let mapping = $state<Draft>({})
  let lastWrite = $state<string | null>(null)
  let screen = $state<'setup' | 'rows'>('setup')
  let drop: DropTarget | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let setup: Setup | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let rowsView: Preview | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let setupScreen: HTMLDivElement | undefined
  let area: HTMLDivElement

  const accounts = $derived(importable($ledger.accounts))
  const picked = $derived(
    accounts.find((account) => account.id === accountId) ??
      (accounts.length === 1 ? accounts[0] : undefined) ??
      null,
  )
  const held = $derived(picked?.currency ?? null)
  const pickedId = $derived(picked?.id ?? null)
  const liability = $derived(asLiability(mapping, picked))
  const refusal = $derived(opened === null ? null : refusalWords(opened))
  const draft = $derived(listedTo(mapping, accounts))

  const known = knownQuery(window.haveFish)
  $effect(() => known.start())

  const preview = $derived(previewOf(opened, draft, liability, held))
  const rowsShown = $derived(screen === 'rows' && preview !== null)
  $effect(() => {
    if (screen === 'rows' && preview === null) screen = 'setup'
  })

  const asking = $derived(askingOf(preview, pickedId))
  $effect(() => {
    if (asking !== null) known.set(asking)
  })
  $effect(() => known.show(!hidden && asking !== null))
  const lines = $derived(linesFor($known.value, asking))
  const nothingNew = $derived(nothingNewOf(preview, lines))
  const confirming = $derived(confirmingOf(asking, picked, nothingNew))
  const names = $derived(
    picked === null || preview === null ? [] : namesOf(picked, preview.byCurrency, accounts),
  )

  $effect(() => {
    file = opened !== null && 'table' in opened ? opened.file : null
  })

  function takeFile(name: string, bytes: Uint8Array<ArrayBuffer>) {
    opened = openFile(name, bytes)
    mapping = {}
    lastWrite = null
    screen = 'setup'
    void tick().then(() => {
      if (opened === null || !('table' in opened)) return
      if (setupScreen?.contains(document.activeElement) === true) return
      setup?.focus()
    })
  }

  /** Back to the drop target and the imports list. */
  function close() {
    opened = null
    mapping = {}
    screen = 'setup'
    void tick().then(() => drop?.focus())
  }

  function wrote(words: string, bytes: Uint8Array<ArrayBuffer>) {
    lastWrite = words
    if (stillOpen(opened, bytes)) close()
  }

  /** Esc closes a preview with nothing new. */
  function escapeAnywhere(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || hidden) return
    const from = event.target
    if (from !== document.body && !(from instanceof Node && area.contains(from))) return
    if (!nothingNew) return
    event.preventDefault()
    close()
  }

  function answer(given: Answer) {
    mapping = answered(mapping, given)
  }

  function showRows() {
    screen = 'rows'
    void tick().then(() => rowsView?.focus())
  }

  function goSetup(id: string) {
    screen = 'setup'
    void tick().then(() => setup?.focus(id))
  }

  /** Coming here from another place, or from Ctrl+I: the first thing to do on the screen drawn. */
  export function focus() {
    if (opened === null || !('table' in opened)) drop?.focus()
    else if (rowsShown) rowsView?.focus()
    else setup?.focus()
  }
</script>

<svelte:window onkeydown={escapeAnywhere} />

<div class="statement" bind:this={area} class:rows={rowsShown} {@attach holdRepeats}>
  <div class="drop" hidden={rowsShown}>
    <DropTarget
      bind:this={drop}
      words={refusal ?? lastWrite ?? copy.imports.drop.prompt}
      refused={refusal !== null}
      onfile={takeFile}
    />
  </div>
  <div class="body">
    {#if opened !== null && 'table' in opened}
      <div class="setup-screen" bind:this={setupScreen} hidden={rowsShown}>
        <Setup
          bind:this={setup}
          {accounts}
          account={picked}
          table={opened.table}
          mapping={draft}
          {liability}
          found={preview?.found ?? []}
          onaccount={(id) => (accountId = id)}
          onmapping={(next) => (mapping = next)}
          onrows={showRows}
        >
          {#snippet beside(waiting: boolean)}
            {#if !rowsShown && opened !== null && 'table' in opened}
              <Beside table={opened.table} {preview} {waiting} />
            {/if}
          {/snippet}
        </Setup>
      </div>
      <div class="rows-screen" hidden={!rowsShown}>
        <div class="bar">
          <p>{copy.imports.rows.into(copy.imports.accounts(names))}</p>
          <Button data-swap onclick={() => goSetup('import-account')}>
            {copy.imports.rows.change}
          </Button>
        </div>
        {#if preview !== null}
          {#if rowsShown}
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
            />
          {/if}
          {#if confirming !== null}
            <Confirm
              input={confirming.asking}
              {names}
              ondone={wrote}
              {onrefused}
              stop={preview.stop}
              waits={preview.waits}
              waiting={preview.waiting}
              onanswer={answer}
              onsetup={goSetup}
            />
          {/if}
        {/if}
      </div>
    {:else}
      {@render idle()}
    {/if}
  </div>
</div>

<style>
  .statement {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    align-content: start;
    gap: var(--space-4);
  }

  .statement.rows {
    grid-template-rows: minmax(0, 1fr);
  }

  .body {
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
  }

  .setup-screen,
  .rows-screen {
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
  }

  .rows-screen {
    grid-template-rows: auto minmax(min-content, 1fr) auto;
    gap: var(--space-4);
  }

  .setup-screen[hidden],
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
