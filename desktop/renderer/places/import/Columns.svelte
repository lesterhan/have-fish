<script lang="ts">
  // The account, the column mapping (one column for one role) and how the amounts read.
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
    /** Whether the amounts read as a card's statement writes them. */
    liability: boolean
    onaccount: (id: string) => void
    onassign: (role: Role, column: string) => void
    /** Currency's None: every row is in the account's currency. */
    onnone: () => void
    onliability: (on: boolean) => void
  }
  let {
    accounts,
    accountId,
    header,
    mapping,
    liability,
    onaccount,
    onassign,
    onnone,
    onliability,
  }: Props = $props()

  const names = $derived(columnsOf(header))

  type Column = {
    role: Role
    id: string
    label: string
    first: string
    /** The first option is a Choose placeholder and can't be chosen back. */
    placeholder: boolean
    /** Two tracks, for words longer than one holds. */
    wide: boolean
  }
  const COLUMNS: readonly Column[] = [
    {
      role: 'date',
      id: 'import-date',
      label: copy.imports.columns.date,
      first: copy.imports.columns.choose,
      placeholder: true,
      wide: false,
    },
    {
      role: 'amount',
      id: 'import-amount',
      label: copy.imports.columns.amount,
      first: copy.imports.columns.choose,
      placeholder: true,
      wide: false,
    },
    {
      role: 'description',
      id: 'import-description',
      label: copy.imports.columns.description,
      first: copy.imports.columns.choose,
      placeholder: true,
      wide: false,
    },
    {
      role: 'currency',
      id: 'import-currency',
      label: copy.imports.columns.currency,
      first: copy.imports.columns.noCurrency,
      placeholder: false,
      wide: true,
    },
  ]

  function valueOf(role: Role): string {
    switch (role) {
      case 'date':
        return mapping.date ?? ''
      case 'amount':
        return mapping.amount?.column ?? ''
      case 'description':
        return mapping.description ?? ''
      case 'currency':
        return mapping.currency ?? ''
    }
  }

  function chose(event: Event & { currentTarget: HTMLSelectElement }) {
    onaccount(event.currentTarget.value)
  }

  function picked(role: Role, event: Event & { currentTarget: HTMLSelectElement }) {
    const column = event.currentTarget.value
    if (column === '') onnone()
    else onassign(role, column)
  }

  function flipped(event: Event & { currentTarget: HTMLInputElement }) {
    onliability(event.currentTarget.checked)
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

  {#each COLUMNS as column (column.role)}
    <div class="column" class:wide={column.wide}>
      <Field id={column.id} label={column.label}>
        {#snippet children(describedby)}
          <select
            id={column.id}
            name={column.role}
            aria-describedby={describedby}
            value={valueOf(column.role)}
            onchange={(event) => picked(column.role, event)}
          >
            <option value="" disabled={column.placeholder}>{column.first}</option>
            {#each names as name (name)}
              <option value={name}>{name}</option>
            {/each}
          </select>
        {/snippet}
      </Field>
    </div>
  {/each}

  <div class="column">
    <Field id="import-liability" label={copy.imports.liability.label}>
      {#snippet note()}{copy.imports.liability.note}{/snippet}
      {#snippet children(describedby)}
        <input
          id="import-liability"
          name="liability"
          type="checkbox"
          role="switch"
          aria-describedby={describedby}
          checked={liability}
          onchange={flipped}
        />
      {/snippet}
    </Field>
  </div>
</section>

<style>
  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    align-items: start;
    gap: var(--space-3);
  }

  .column {
    min-width: 0;
  }

  .wide {
    grid-column: span 2;
  }

  .none {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--color-muted);
  }
</style>
