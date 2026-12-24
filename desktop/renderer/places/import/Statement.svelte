<script lang="ts">
  // The statement being read: a file dropped, its columns mapped, its rows shown, and a confirm
  // that writes them; while none is being read, what the place shows under the drop target.
  import { tick, type Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Columns from './Columns.svelte'
  import Confirm from './Confirm.svelte'
  import { listedTo, namesOf } from './currencies'
  import Currencies from './Currencies.svelte'
  import DropTarget from './DropTarget.svelte'
  import type { Group } from './fields'
  import { knownQuery, linesFor, stateOf } from './known'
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

  type Props = {
    /** The ledger's lists: its accounts to import into. */
    ledger: LedgerStore
    /** A write refused: its words, for the place's notice. */
    onrefused: (words: string) => void
    /** What the place shows under the drop target until a file is read: none, or one refused. */
    idle: Snippet
    /** The place hidden, or an import open over the statement: nothing is asked. */
    hidden: boolean
  }
  let { ledger, onrefused, idle, hidden }: Props = $props()

  let opened = $state<Opened | null>(null)
  let accountId = $state<string | null>(null)
  let mapping = $state<Draft>({})
  let lastWrite = $state<string | null>(null)
  let drop: DropTarget | undefined
  let currencies: Currencies | undefined = $state()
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

  const asking = $derived.by(() => {
    if (preview === null || !preview.result.ok || pickedId === null) return null
    return {
      file: preview.file,
      bytes: preview.bytes,
      accountId: pickedId,
      mapping: preview.mapping,
      ...(preview.byCurrency.length === 0 ? {} : { byCurrency: preview.byCurrency }),
    }
  })
  $effect(() => {
    if (asking !== null) known.set(asking)
  })
  $effect(() => known.show(!hidden && asking !== null))
  const lines = $derived(linesFor($known.value, asking))
  const nothingNew = $derived(
    preview !== null &&
      preview.result.ok &&
      stateOf(preview.result.rows, lines, preview.movesWaiting).state === 'nothing-new',
  )
  const confirming = $derived(
    asking !== null && picked !== null && !nothingNew ? { asking, picked } : null,
  )
  const holds = $derived.by((): readonly Group[] => {
    if (preview === null || confirming === null) return []
    if (preview.stop !== null) {
      return preview.stop.group === null ? [] : [preview.stop.group]
    }
    if (lines === null) return []
    return preview.waits.flatMap((wait) => (wait.group === null ? [] : [wait.group]))
  })

  function takeFile(name: string, bytes: Uint8Array<ArrayBuffer>) {
    opened = openFile(name, bytes)
    mapping = {}
    lastWrite = null
  }

  /** Back to the drop target and the imports list. */
  function close() {
    opened = null
    mapping = {}
    drop?.focus()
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

  function changeAccount(id: string) {
    accountId = id
  }

  /** An answer under the rows, then the cursor on the first currency still waiting. */
  function answer(given: Answer) {
    mapping = answered(mapping, given)
    void tick().then(() => {
      if (preview === null) return
      const hasButton = preview.stop !== null || preview.waits.some((wait) => wait.answer !== null)
      if (hasButton) return
      const code = preview.waiting[0]
      if (code !== undefined) currencies?.focus(code)
    })
  }

  /** Coming here from another place, or from Ctrl+I: the cursor on the drop target. */
  export function focus() {
    drop?.focus()
  }
</script>

<svelte:window onkeydown={escapeAnywhere} />

<div class="statement" bind:this={area} class:idle={!(opened !== null && 'table' in opened)}>
  <DropTarget
    bind:this={drop}
    words={refusal ?? lastWrite ?? copy.imports.drop.prompt}
    refused={refusal !== null}
    onfile={takeFile}
  />
  {#if opened !== null && 'table' in opened}
    <div class="mapping">
      <Columns
        {accounts}
        account={picked}
        table={opened.table}
        mapping={draft}
        {liability}
        {holds}
        onaccount={changeAccount}
        onmapping={(next) => (mapping = next)}
      />
      {#if preview !== null && preview.found.length > 0}
        <Currencies
          bind:this={currencies}
          {accounts}
          currencies={preview.found}
          mapping={draft}
          onmapping={(next) => (mapping = next)}
        />
      {/if}
    </div>
    {#if preview !== null}
      <Preview
        file={preview.file}
        result={preview.result}
        held={preview.held}
        known={lines}
        written={preview.written}
        movesWaiting={preview.movesWaiting}
        readAs={preview.readAs}
      />
      {#if confirming !== null}
        <Confirm
          input={confirming.asking}
          names={namesOf(confirming.picked, preview.byCurrency, accounts)}
          ondone={wrote}
          {onrefused}
          stop={preview.stop}
          waits={preview.waits}
          onanswer={answer}
        />
      {/if}
    {/if}
  {:else}
    {@render idle()}
  {/if}
</div>

<style>
  .statement {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, auto) minmax(7.5rem, 1fr) auto;
    align-content: start;
    gap: var(--space-4);
  }

  .statement.idle {
    grid-template-rows: auto minmax(0, 1fr);
  }

  .mapping {
    min-width: 0;
    min-height: 0;
    display: grid;
    align-content: start;
    gap: var(--space-4);
    overflow-y: auto;
    padding: var(--space-1);
    margin: calc(-1 * var(--space-1));
  }
</style>
