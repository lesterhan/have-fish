<script lang="ts">
  // One step's pickers: the account, the columns, the words, the press and how amounts read.
  import type { CsvTable } from '@have-fish/core/csv'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Button from '../../parts/Button.svelte'
  import Field from '../../parts/Field.svelte'
  import Direction from './Direction.svelte'
  import Status from './Status.svelte'
  import { COLUMNS, type Column, type ColumnStep } from './fields'
  import { asking, assign, byHand, columnsOf, type Draft, pickNone, type Role } from './importing'
  import { mixedColumn } from './preview'
  import { holderOf, NONE_VALUE, offerOf, pressOffer, showsPicker } from './setup'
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
    /** The step drawn. */
    step: ColumnStep
    onaccount: (id: string) => void
    /** A new draft: a column picked, the switch flipped or a word chosen. */
    onmapping: (next: Draft) => void
  }
  let {
    accounts,
    account,
    table,
    mapping,
    liability,
    step,
    onaccount,
    onmapping,
  }: Props = $props()

  const names = $derived(columnsOf(table.header))
  const words = $derived(mapping.direction === undefined ? [] : wordsOf(table, mapping.direction))
  const pickers = $derived(
    COLUMNS.filter((column) => column.step === step && showsPicker(mapping, column.role)),
  )
  const held = $derived(account?.currency ?? null)
  const mixed = $derived(held === null ? null : mixedColumn(table, mapping, held))
  const offer = $derived(offerOf(mapping, mixed, held))
  let area: HTMLElement | undefined

  function valueOf(role: Role): string {
    const value = mapping[role]
    if (typeof value === 'string') return value
    return asking(role) && mapping.answeredNone?.includes(role) === true ? NONE_VALUE : ''
  }

  function describedBy(column: Column, describedby: string | undefined): string | undefined {
    const showWhy = column.role === 'currency' && offer?.kind === 'mixed'
    const ids = [describedby, showWhy ? 'import-not-offered' : undefined].filter(
      (id): id is string => id !== undefined,
    )
    return ids.length === 0 ? undefined : ids.join(' ')
  }

  function chose(event: Event & { currentTarget: HTMLSelectElement }) {
    onaccount(event.currentTarget.value)
  }

  function picked(field: Column, event: Event & { currentTarget: HTMLSelectElement }) {
    const column = event.currentTarget.value
    if (column === NONE_VALUE) {
      if (asking(field.role)) onmapping(pickNone(mapping, field.role))
    } else if (column === '') {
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

  function sorted(word: string, went: boolean) {
    onmapping(sortStatus(mapping, word, went))
  }

  function feeIs(event: Event & { currentTarget: HTMLSelectElement }) {
    const feeOn = event.currentTarget.value
    if (feeOn === 'top' || feeOn === 'part') onmapping({ ...mapping, feeOn })
  }

  /** Puts the cursor on the picker with that id. */
  export function focus(id: string): void {
    area?.querySelector<HTMLElement>(`#${id}`)?.focus()
  }
</script>

{#snippet picker(column: Column)}
  <div class="column" class:wide={column.wide}>
    <Field id={column.id} label={column.label}>
      {#snippet children(describedby)}
        <select
          id={column.id}
          name={column.role}
          aria-describedby={describedBy(column, describedby)}
          value={valueOf(column.role)}
          onchange={(event) => picked(column, event)}
        >
          <option value="" disabled={column.placeholder || asking(column.role)}>
            {asking(column.role) ? copy.imports.columns.choose : column.first}
          </option>
          {#if asking(column.role)}
            <option value={NONE_VALUE}>{column.first}</option>
          {/if}
          {#each names as name (name)}
            {@const holder = holderOf(mapping, column.role, name)}
            <option value={name}>
              {holder === null ? name : copy.imports.columns.usedBy(name, holder)}
            </option>
          {/each}
        </select>
      {/snippet}
    </Field>
  </div>
{/snippet}

<section class="columns" bind:this={area}>
  {#if step === 'basics'}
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
  {/if}

  {#if step === 'direction' && mapping.direction === undefined}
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
  {/if}

  {#each pickers as column (column.role)}
    {@render picker(column)}
  {/each}

  {#if step === 'currencies' && offer !== null}
    {#if offer.kind === 'mixed'}
      <p id="import-not-offered" class="none">
        {copy.imports.setup.notOffered(offer.mixed.column, offer.mixed.codes, offer.held)}
      </p>
    {:else}
      <div class="press">
        <Button onclick={() => onmapping(pressOffer(mapping, offer.kind))}>
          {offer.kind === 'held'
            ? copy.imports.setup.allHeld(offer.held)
            : copy.imports.setup.rest}
        </Button>
      </div>
    {/if}
  {/if}

  {#if step === 'status' && mapping.status === undefined}
    <div class="press">
      <Button onclick={() => onmapping(pickNone(mapping, 'status'))}>
        {copy.imports.setup.everyRow}
      </Button>
    </div>
  {/if}

  {#if step === 'currencies' && mapping.fee !== undefined}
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

  {#if step === 'direction' && mapping.direction !== undefined}
    <Direction
      {words}
      outWord={mapping.outWord}
      inWord={mapping.inWord}
      moveWord={mapping.moveWord}
      onword={word}
    />
  {/if}

  {#if step === 'status' && mapping.status !== undefined}
    <Status column={mapping.status} sorts={mapping.sorts} onsort={sorted} />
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

  .column :global(input[role='switch']) {
    justify-self: start;
    margin: 0;
  }

  .press {
    grid-column: 1 / -1;
  }

  .none {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--color-muted);
  }
</style>
