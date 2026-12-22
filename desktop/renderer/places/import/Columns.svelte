<script lang="ts">
  // The account and the column mapping: one column for one role.
  import type { Mapping } from '@have-fish/core/statement'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Field from '../../parts/Field.svelte'
  import { columnsOf, type Role } from './importing'

  type Props = {
    accounts: readonly ListedAccount[]
    accountId: string | null
    header: readonly string[]
    mapping: Partial<Mapping>
    onaccount: (id: string | null) => void
    onassign: (role: Role, column: string | null) => void
  }
  let { accounts, accountId, header, mapping, onaccount, onassign }: Props = $props()

  const names = $derived(columnsOf(header))

  function chose(event: Event & { currentTarget: HTMLSelectElement }) {
    onaccount(event.currentTarget.value === '' ? null : event.currentTarget.value)
  }

  function picked(role: Role, event: Event & { currentTarget: HTMLSelectElement }) {
    onassign(role, event.currentTarget.value === '' ? null : event.currentTarget.value)
  }
</script>

<section class="columns">
  {#if accounts.length === 0}
    <p class="none">{copy.imports.account.none}</p>
  {:else}
    <Field id="import-account" label={copy.imports.account.label}>
      {#snippet children(describedby)}
        <select
          id="import-account"
          name="account"
          aria-describedby={describedby}
          value={accountId ?? ''}
          onchange={chose}
        >
          {#if accounts.length > 1}
            <option value="" disabled>{copy.imports.account.choose}</option>
          {/if}
          {#each accounts as account (account.id)}
            <option value={account.id}>{account.name}</option>
          {/each}
        </select>
      {/snippet}
    </Field>
  {/if}

  <Field id="import-date" label={copy.imports.columns.date}>
    {#snippet children(describedby)}
      <select
        id="import-date"
        name="date"
        aria-describedby={describedby}
        value={mapping.date ?? ''}
        onchange={(event) => picked('date', event)}
      >
        <option value="" disabled>{copy.imports.columns.choose}</option>
        {#each names as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    {/snippet}
  </Field>

  <Field id="import-amount" label={copy.imports.columns.amount}>
    {#snippet children(describedby)}
      <select
        id="import-amount"
        name="amount"
        aria-describedby={describedby}
        value={mapping.amount?.column ?? ''}
        onchange={(event) => picked('amount', event)}
      >
        <option value="" disabled>{copy.imports.columns.choose}</option>
        {#each names as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    {/snippet}
  </Field>

  <Field id="import-description" label={copy.imports.columns.description}>
    {#snippet children(describedby)}
      <select
        id="import-description"
        name="description"
        aria-describedby={describedby}
        value={mapping.description ?? ''}
        onchange={(event) => picked('description', event)}
      >
        <option value="" disabled>{copy.imports.columns.choose}</option>
        {#each names as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    {/snippet}
  </Field>

  <Field id="import-currency" label={copy.imports.columns.currency}>
    {#snippet children(describedby)}
      <select
        id="import-currency"
        name="currency"
        aria-describedby={describedby}
        value={mapping.currency ?? ''}
        onchange={(event) => picked('currency', event)}
      >
        <option value="" disabled>{copy.imports.columns.noCurrency}</option>
        {#each names as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    {/snippet}
  </Field>
</section>

<style>
  .columns {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: var(--space-3);
  }

  .columns :global(.field) {
    flex: 1 1 9rem;
    min-inline-size: 9rem;
  }

  .none {
    margin: 0;
    color: var(--color-muted);
  }
</style>
