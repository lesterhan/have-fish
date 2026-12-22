<script lang="ts">
  // The Import place: a bank statement dropped, its columns mapped, and its rows shown as they
  // would be written. Nothing here writes.
  import type { Mapping } from '@have-fish/core/statement'
  import { readStatement } from '@have-fish/core/statement'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import Columns from './Columns.svelte'
  import DropTarget from './DropTarget.svelte'
  import { assign, complete, importable, openFile, type Opened, type Role } from './importing'
  import Preview from './Preview.svelte'

  type Props = {
    hidden: boolean
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
  }
  let { hidden, ledger }: Props = $props()

  let opened = $state<Opened | null>(null)
  let accountId = $state<string | null>(null)
  let mapping = $state<Partial<Mapping>>({})
  let error = $state<string | null>(null)
  let drop: DropTarget | undefined

  const accounts = $derived(importable($ledger.accounts))
  const picked = $derived(
    accounts.find((account) => account.id === accountId) ??
      (accounts.length === 1 ? accounts[0] : undefined) ??
      null,
  )

  const dropRefused = $derived(opened !== null && 'refusal' in opened)
  const dropWords = $derived.by(() => {
    if (opened === null || !('refusal' in opened)) return copy.imports.drop.prompt
    const { file, refusal } = opened
    switch (refusal.why) {
      case 'notCsv':
        return copy.imports.drop.notCsv(file)
      case 'empty':
        return copy.imports.drop.empty(file)
      case 'tooFew':
        return copy.imports.drop.tooFew(file)
      case 'repeated':
        return copy.imports.drop.repeated(file, refusal.name)
      case 'quote':
        return copy.imports.drop.quote(file, refusal.line)
      case 'ragged':
        return copy.imports.drop.ragged(file, refusal.line, refusal.cells, refusal.columns)
    }
  })

  const preview = $derived.by(() => {
    if (opened === null || !('table' in opened)) return null
    if (picked === null || picked.currency === null) return null
    const done = complete(mapping)
    if (done === null) return null
    return {
      file: opened.file,
      held: picked.currency,
      result: readStatement(opened.table, done, picked.currency),
    }
  })

  function takeFile(name: string, text: string) {
    opened = openFile(name, text)
    mapping = {}
  }

  function changeAccount(id: string | null) {
    accountId = id
  }

  function changeColumn(role: Role, column: string | null) {
    mapping = assign(mapping, role, column)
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
    <DropTarget bind:this={drop} words={dropWords} refused={dropRefused} onfile={takeFile} />
    {#if opened !== null && 'table' in opened}
      <Columns
        {accounts}
        accountId={picked?.id ?? null}
        header={opened.table.header}
        {mapping}
        onaccount={changeAccount}
        onassign={changeColumn}
      />
      {#if preview !== null}
        <Preview file={preview.file} result={preview.result} held={preview.held} />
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
    grid-template-rows: auto auto auto minmax(0, 1fr);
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
