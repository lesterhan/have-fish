<script lang="ts">
  // The account, the column mapping (one column for one role) and how the amounts read.
  import type { CsvTable } from '@have-fish/core/csv'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Field from '../../parts/Field.svelte'
  import Direction from './Direction.svelte'
  import Status from './Status.svelte'
  import { COLUMNS, type Column } from './fields'
  import {
    assign,
    byHand,
    columnsOf,
    type Draft,
    intoAccount,
    pickMoveTo,
    type Role,
  } from './importing'
  import { chooseWord, pickStatus, sortStatus, wordsOf } from './words'

  type Props = {
    accounts: readonly ListedAccount[]
    /** The account picked: its id is the select's value. */
    account: ListedAccount | null
    /** The statement's table: its header names the columns. */
    table: CsvTable
    mapping: Draft
    /** Whether the amounts read as a card's statement writes them. */
    liability: boolean
    onaccount: (id: string) => void
    /** A new draft: a column picked, the switch flipped or a word chosen. */
    onmapping: (next: Draft) => void
  }
  let { accounts, account, table, mapping, liability, onaccount, onmapping }: Props = $props()

  const names = $derived(columnsOf(table.header))
  const words = $derived(mapping.direction === undefined ? [] : wordsOf(table, mapping.direction))
  const others = $derived(accounts.filter((one) => one.id !== account?.id))

  function valueOf(role: Role): string {
    return mapping[role] ?? ''
  }

  function chose(event: Event & { currentTarget: HTMLSelectElement }) {
    const id = event.currentTarget.value
    onaccount(id)
    const next = intoAccount(mapping, id)
    if (next !== mapping) onmapping(next)
  }

  function picked(field: Column, event: Event & { currentTarget: HTMLSelectElement }) {
    const column = event.currentTarget.value
    if (column === '') {
      if (!field.placeholder) onmapping(assign(mapping, field.role, null))
    } else if (field.role === 'status') onmapping(pickStatus(mapping, table, column))
    else onmapping(assign(mapping, field.role, column))
  }

  function flipped(event: Event & { currentTarget: HTMLInputElement }) {
    onmapping(byHand(mapping, event.currentTarget.checked, account))
  }

  function word(side: 'out' | 'in' | 'move', chosen: string) {
    onmapping(chooseWord(mapping, side, chosen, words))
  }

  function moved(event: Event & { currentTarget: HTMLSelectElement }) {
    onmapping(pickMoveTo(mapping, accounts, event.currentTarget.value))
  }

  function sorted(word: string, went: boolean) {
    onmapping(sortStatus(mapping, word, went))
  }

  function feeIs(event: Event & { currentTarget: HTMLSelectElement }) {
    const feeOn = event.currentTarget.value
    if (feeOn === 'top' || feeOn === 'part') onmapping({ ...mapping, feeOn })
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
          value={account?.id ?? ''}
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
            onchange={(event) => picked(column, event)}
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

  {#if mapping.direction === undefined}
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
  {:else}
    <Direction
      {words}
      outWord={mapping.outWord}
      inWord={mapping.inWord}
      moveWord={mapping.moveWord}
      onword={word}
    />
  {/if}

  {#if mapping.moveWord !== undefined}
    <div class="column wide">
      <Field id="import-move-to" label={copy.imports.move.label}>
        {#snippet children(describedby)}
          <select
            id="import-move-to"
            name="move-to"
            aria-describedby={describedby}
            value={mapping.moveTo?.account ?? ''}
            onchange={moved}
          >
            <option value="" disabled>{copy.imports.account.choose}</option>
            {#each others as other (other.id)}
              <option value={other.id}>{other.name}</option>
            {/each}
          </select>
        {/snippet}
      </Field>
    </div>
  {/if}

  {#if mapping.status !== undefined}
    <Status column={mapping.status} sorts={mapping.sorts} onsort={sorted} />
  {/if}

  {#if mapping.fee !== undefined}
    <div class="column wide">
      <Field id="import-fee-on" label={copy.imports.fee.label}>
        {#snippet children(describedby)}
          <select
            id="import-fee-on"
            name="feeOn"
            aria-describedby={describedby}
            value={mapping.feeOn ?? ''}
            onchange={feeIs}
          >
            <option value="" disabled>{copy.imports.fee.choose}</option>
            <option value="top">{copy.imports.fee.top}</option>
            <option value="part">{copy.imports.fee.part}</option>
          </select>
        {/snippet}
      </Field>
    </div>
  {/if}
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
