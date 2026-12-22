<script lang="ts">
  // The Import place: a bank statement dropped, its columns mapped, its rows shown, and a
  // confirm that writes them.
  import { readStatement } from '@have-fish/core/statement'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import Columns from './Columns.svelte'
  import Confirm from './Confirm.svelte'
  import DropTarget from './DropTarget.svelte'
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
    hidden: boolean
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
  }
  let { hidden, ledger }: Props = $props()

  let opened = $state<Opened | null>(null)
  let accountId = $state<string | null>(null)
  let mapping = $state<Draft>({})
  let error = $state<string | null>(null)
  let lastWrite = $state<string | null>(null)
  let drop: DropTarget | undefined

  const accounts = $derived(importable($ledger.accounts))
  const picked = $derived(
    accounts.find((account) => account.id === accountId) ??
      (accounts.length === 1 ? accounts[0] : undefined) ??
      null,
  )
  const held = $derived(picked?.currency ?? null)
  const liability = $derived(asLiability(mapping, picked))
  const refusal = $derived(opened === null ? null : refusalWords(opened))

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

  function dismiss() {
    error = null
  }

  /** Coming here from another place, or from Ctrl+I: the cursor on the drop target. */
  export function focus() {
    drop?.focus()
  }

  /** Nothing here to select: an undo never shows Import. */
  export function show(_id: string): Promise<void> {
    return Promise.resolve()
  }

  /** An undo or redo refused while this place is showing. */
  export function refused(words: string) {
    error = words
  }
</script>

<main class="import" {hidden}>
  <section class="place" aria-label={copy.imports.title}>
    <div class="top">
      <Header title={copy.imports.title} />
      {#if error}<Notice words={error} ondismiss={dismiss} />{/if}
    </div>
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
        <Preview file={preview.file} result={preview.result} held={preview.held} />
        {#if preview.result.ok && picked !== null}
          <Confirm
            file={preview.file}
            bytes={preview.bytes}
            account={picked}
            mapping={preview.mapping}
            ondone={wrote}
            onrefused={refused}
          />
        {/if}
      {/if}
    {/if}
  </section>
</main>

<style>
  main {
    min-height: 0;
    display: grid;
    padding: var(--space-4);
  }

  main[hidden] {
    display: none;
  }

  .place {
    min-height: 0;
    display: grid;
    grid-template-rows: auto auto auto minmax(0, 1fr) auto;
    align-content: start;
    gap: var(--space-4);
  }

  .top {
    display: grid;
    gap: var(--space-3);
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    main {
      padding: var(--space-3);
    }
  }
</style>
