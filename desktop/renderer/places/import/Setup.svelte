<script lang="ts">
  // The statement's setup: the account, columns and currencies, then the way to its rows.
  import type { CsvTable } from '@have-fish/core/csv'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Button from '../../parts/Button.svelte'
  import Columns from './Columns.svelte'
  import Currencies from './Currencies.svelte'
  import type { Group } from './fields'
  import type { Draft } from './importing'
  import { missingOf } from './setup'

  type Props = {
    accounts: readonly ListedAccount[]
    account: ListedAccount | null
    table: CsvTable
    mapping: Draft
    liability: boolean
    holds: readonly Group[]
    /** The rows' other currencies, as first met. */
    found: readonly string[]
    onaccount: (id: string) => void
    onmapping: (next: Draft) => void
    onrows: () => void
  }
  let {
    accounts,
    account,
    table,
    mapping,
    liability,
    holds,
    found,
    onaccount,
    onmapping,
    onrows,
  }: Props = $props()

  let columns: Columns | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when focusing after a Go to)
  let currencies: Currencies | undefined
  let see: Button | undefined
  const missing = $derived(missingOf(mapping, account))

  /** With an id, opens its group and puts the cursor on it; without, the first thing to do. */
  export async function focus(id?: string): Promise<void> {
    if (id !== undefined) {
      if (id.startsWith('import-to-')) currencies?.focus(id.slice('import-to-'.length))
      else await columns?.focus(id)
      return
    }
    const first = missing.find((pick) => pick.id !== 'import-account' || accounts.length > 0)
    if (first !== undefined) await focus(first.id)
    else see?.focus()
  }

  function seeRows() {
    if (missing.length > 0) {
      void focus()
      return
    }
    onrows()
  }
</script>

<div class="setup">
  <div class="mapping">
    <Columns
      bind:this={columns}
      {accounts}
      {account}
      {table}
      {mapping}
      {liability}
      {holds}
      {onaccount}
      {onmapping}
    />
    {#if found.length > 0}
      <Currencies
        bind:this={currencies}
        {accounts}
        currencies={found}
        {mapping}
        {onmapping}
      />
    {/if}
  </div>
  <div class="foot">
    <Button
      bind:this={see}
      aria-describedby={missing.length > 0 ? 'import-setup-missing' : undefined}
      onclick={seeRows}
    >
      {copy.imports.setup.see}
    </Button>
    {#if missing.length > 0}
      <p id="import-setup-missing">{copy.imports.setup.missing(missing.map((pick) => pick.label))}</p>
    {/if}
  </div>
</div>

<style>
  .setup {
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    gap: var(--space-4);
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

  .foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .foot p {
    margin: 0;
  }
</style>
