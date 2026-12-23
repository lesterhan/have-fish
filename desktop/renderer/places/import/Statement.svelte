<script lang="ts">
  // The statement being read: a file dropped, its columns mapped, its rows shown, and a confirm
  // that writes them; while none is being read, what the place shows under the drop target.
  import { readStatement } from '@have-fish/core/statement'
  import type { Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Columns from './Columns.svelte'
  import Confirm from './Confirm.svelte'
  import DropTarget from './DropTarget.svelte'
  import { knownQuery, linesFor, stateOf } from './known'
  import {
    asLiability,
    assign,
    byHand,
    complete,
    type Draft,
    importable,
    openFile,
    type Opened,
    refusalWords,
    type Role,
    stillOpen,
  } from './importing'
  import Preview from './Preview.svelte'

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

  const known = knownQuery(window.haveFish)
  $effect(() => known.start())

  const preview = $derived.by(() => {
    if (opened === null || !('table' in opened)) return null
    if (held === null) return null
    const done = complete(mapping, liability)
    if (done === null) return null
    return {
      file: opened.file,
      held,
      bytes: opened.bytes,
      mapping: done,
      result: readStatement(opened.table, done, held),
    }
  })

  const asking = $derived(
    preview !== null && preview.result.ok && pickedId !== null
      ? {
          file: preview.file,
          bytes: preview.bytes,
          accountId: pickedId,
          mapping: preview.mapping,
        }
      : null,
  )
  $effect(() => {
    if (asking !== null) known.set(asking)
  })
  $effect(() => known.show(!hidden && asking !== null))
  const lines = $derived(linesFor($known.value, asking))
  const nothingNew = $derived(
    preview !== null &&
      preview.result.ok &&
      stateOf(preview.result.rows, preview.held, lines).state === 'nothing-new',
  )

  function takeFile(name: string, bytes: Uint8Array<ArrayBuffer>) {
    opened = openFile(name, bytes)
    mapping = {}
    lastWrite = null
  }

  function wrote(words: string, bytes: Uint8Array<ArrayBuffer>) {
    lastWrite = words
    if (!stillOpen(opened, bytes)) return
    opened = null
    mapping = {}
    drop?.focus()
  }

  /** Esc on a preview with nothing new: back to the drop target and the imports list. */
  function escapeAnywhere(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || hidden) return
    const from = event.target
    if (from !== document.body && !(from instanceof Node && area.contains(from))) return
    if (!nothingNew) return
    event.preventDefault()
    opened = null
    mapping = {}
    drop?.focus()
  }

  function changeAccount(id: string) {
    accountId = id
  }

  function changeColumn(role: Role, column: string) {
    mapping = assign(mapping, role, column)
  }

  function changeLiability(on: boolean) {
    mapping = byHand(mapping, on, picked)
  }

  function noCurrency() {
    mapping = assign(mapping, 'currency', null)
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
    <Columns
      {accounts}
      accountId={picked?.id ?? null}
      header={opened.table.header}
      {mapping}
      {liability}
      onaccount={changeAccount}
      onassign={changeColumn}
      onnone={noCurrency}
      onliability={changeLiability}
    />
    {#if preview !== null}
      <Preview file={preview.file} result={preview.result} held={preview.held} known={lines} />
      {#if preview.result.ok && picked !== null && !nothingNew}
        <Confirm
          file={preview.file}
          bytes={preview.bytes}
          account={picked}
          mapping={preview.mapping}
          ondone={wrote}
          {onrefused}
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
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    align-content: start;
    gap: var(--space-4);
  }

  .statement.idle {
    grid-template-rows: auto minmax(0, 1fr);
  }
</style>
