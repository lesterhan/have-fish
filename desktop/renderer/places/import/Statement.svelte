<script lang="ts">
  // The statement being read: a file dropped, its columns mapped, its rows shown, and a confirm
  // that writes them; while none is being read, what the place shows under the drop target.
  import type { Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Columns from './Columns.svelte'
  import Confirm from './Confirm.svelte'
  import Currencies from './Currencies.svelte'
  import DropTarget from './DropTarget.svelte'
  import { knownQuery, linesFor, stateOf } from './known'
  import {
    asLiability,
    type Draft,
    importable,
    listedMoveTo,
    openFile,
    type Opened,
    refusalWords,
    stillOpen,
  } from './importing'
  import Preview from './Preview.svelte'
  import { previewOf } from './preview'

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

  let lastAccounts: ReturnType<typeof importable> = []
  let lastAccountKey = ''
  const accounts = $derived.by(() => {
    const next = importable($ledger.accounts)
    const key = next.map((one) => `${one.id}\0${one.name}\0${one.kind}\0${one.currency}`).join('\0')
    if (key === lastAccountKey) return lastAccounts
    lastAccountKey = key
    lastAccounts = next
    return next
  })
  const picked = $derived(
    accounts.find((account) => account.id === accountId) ??
      (accounts.length === 1 ? accounts[0] : undefined) ??
      null,
  )
  const held = $derived(picked?.currency ?? null)
  const pickedId = $derived(picked?.id ?? null)
  const liability = $derived(asLiability(mapping, picked))
  const refusal = $derived(opened === null ? null : refusalWords(opened))
  const draft = $derived(listedMoveTo(mapping, accounts))

  const known = knownQuery(window.haveFish)
  $effect(() => known.start())

  const preview = $derived(previewOf(opened, draft, liability, held, accounts))

  const asking = $derived.by(() => {
    if (preview === null || !preview.result.ok || pickedId === null) return null
    const byCurrency = preview.also.flatMap((account, at) => {
      const currency = preview.written[at + 1]
      return currency === undefined ? [] : [{ currency, accountId: account.id }]
    })
    return {
      file: preview.file,
      bytes: preview.bytes,
      accountId: pickedId,
      mapping: preview.mapping,
      ...(byCurrency.length === 0 ? {} : { byCurrency }),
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
      stateOf(preview.result.rows, preview.written, lines).state === 'nothing-new',
  )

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
        onaccount={changeAccount}
        onmapping={(next) => (mapping = next)}
      />
      {#if preview !== null && preview.found.length > 0}
        <Currencies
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
        readAs={preview.readAs}
      />
      {#if preview.result.ok && picked !== null && !nothingNew}
        <Confirm
          file={preview.file}
          bytes={preview.bytes}
          account={picked}
          mapping={preview.mapping}
          also={preview.also}
          ondone={wrote}
          {onrefused}
          stop={preview.stop}
          onkeep={() => (mapping = { ...mapping, keepNone: true })}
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

  .mapping {
    min-width: 0;
    display: grid;
    align-content: start;
    gap: var(--space-4);
  }
</style>
