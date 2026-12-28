<script lang="ts">
  // The statement being read: its setup, or its rows when it is set up as last time; while
  // none is being read, what the place shows under the drop target.
  import { tick, type Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Beside from './Beside.svelte'
  import DropTarget from './DropTarget.svelte'
  import {
    asLiability,
    type Draft,
    importable,
    openFile,
    type Opened,
    refusalWords,
    stillOpen,
  } from './importing'
  import { formatsQuery, recall, recallCaughtUp } from './kept'
  import { type Answer, answered } from './preview'
  import { holdRepeats } from './repeat'
  import RowsScreen from './RowsScreen.svelte'
  import Setup from './Setup.svelte'
  import { ownPicks, suggesting } from './suggest'
  import { keepingWithin } from './within'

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
  let said = $state<string | null>(null)
  let screen = $state<'setup' | 'rows' | 'kept'>('setup')
  let drop: DropTarget | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let setup: Setup | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let rowsView: RowsScreen | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let setupScreen: HTMLDivElement | undefined
  let area: HTMLDivElement

  const accounts = $derived(importable($ledger.accounts))
  const picked = $derived(
    accounts.find((account) => account.id === accountId) ??
      (accounts.length === 1 ? accounts[0] : undefined) ??
      null,
  )
  const liability = $derived(asLiability(mapping, picked))
  const refusal = $derived(opened === null ? null : refusalWords(opened))
  const suggest = suggesting()
  const within = keepingWithin()
  const reading = $derived(suggest(opened, mapping, liability, picked, accounts))
  const draft = $derived(reading.draft)

  const formats = formatsQuery(window.haveFish)
  $effect(() => formats.start())
  $effect(() => formats.show(!hidden))

  const preview = $derived(within(reading, picked, accounts))
  const rowsShown = $derived(screen !== 'setup' && preview !== null)
  $effect(() => {
    if (screen !== 'setup' && preview === null) screen = 'setup'
  })

  const names = $derived(reading.names)

  $effect(() => {
    file = opened !== null && 'table' in opened ? opened.file : null
  })

  async function takeFile(name: string, bytes: Uint8Array<ArrayBuffer>) {
    const fileOpened = openFile(name, bytes)
    const recalled = await recallCaughtUp(formats, fileOpened, accounts)
    mapping = recalled?.mapping ?? {}
    accountId = recalled?.accountId ?? null
    said = recalled?.said ?? null
    screen = recalled !== null && recalled.ask === null ? 'kept' : 'setup'
    opened = fileOpened
    void tick().then(() => {
      if (opened === null || !('table' in opened)) return
      if (screen === 'kept') rowsView?.focus()
      else if (recalled?.ask != null) setup?.focus(recalled.ask)
      else if (setupScreen?.contains(document.activeElement) !== true) setup?.focus()
    })
  }

  function changeAccount(id: string) {
    accountId = id
    if (opened === null || !('table' in opened)) return
    const recalled = recall(opened, $formats.value ?? [], accounts, id)
    if (recalled !== null) mapping = recalled.mapping
    said = recalled?.said ?? null
  }

  /** Back to the drop target and the imports list. */
  function close() {
    opened = null
    mapping = {}
    screen = 'setup'
    void tick().then(() => drop?.focus())
  }

  function wrote(words: string, bytes: Uint8Array<ArrayBuffer>) {
    said = words
    if (stillOpen(opened, bytes)) close()
  }

  /** Esc closes a preview with nothing new. */
  function escapeAnywhere(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || hidden) return
    const from = event.target
    if (from !== document.body && !(from instanceof Node && area.contains(from))) return
    if (!(rowsView?.nothingNew() ?? false)) return
    event.preventDefault()
    said = null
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
      words={refusal ?? said ?? copy.imports.drop.prompt}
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
          onaccount={changeAccount}
          onmapping={(next) => (mapping = ownPicks(next))}
          onrows={showRows}
        >
          {#snippet beside(waiting: boolean)}
            {#if !rowsShown && opened !== null && 'table' in opened}
              <Beside table={opened.table} {preview} {waiting} />
            {/if}
          {/snippet}
        </Setup>
      </div>
      <RowsScreen
        bind:this={rowsView}
        {hidden}
        screen={rowsShown ? screen : 'setup'}
        {preview}
        {picked}
        {names}
        onanswer={answer}
        onsetup={goSetup}
        ondone={wrote}
        {onrefused}
      />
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

  .setup-screen {
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
  }

  .setup-screen[hidden] {
    display: none;
  }
</style>
