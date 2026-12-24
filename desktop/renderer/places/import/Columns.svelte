<script lang="ts">
  // The account, the column mapping (one column for one role) and how the amounts read, with the
  // pickers a plain file needs first and the rest in groups that open in place.
  import { tick } from 'svelte'
  import type { CsvTable } from '@have-fish/core/csv'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Field from '../../parts/Field.svelte'
  import Fold from '../../parts/Fold.svelte'
  import Direction from './Direction.svelte'
  import Status from './Status.svelte'
  import { COLUMNS, type Column, type Group } from './fields'
  import { GROUPS, mustOpen, summaryOf } from './groups'
  import { assign, byHand, columnsOf, type Draft, type Role } from './importing'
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
    /** The groups a reason under the rows holds open. */
    holds: readonly Group[]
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
    holds,
    onaccount,
    onmapping,
  }: Props = $props()

  const names = $derived(columnsOf(table.header))
  const words = $derived(mapping.direction === undefined ? [] : wordsOf(table, mapping.direction))
  const firstLine = COLUMNS.filter((column) => column.group === null)
  const inGroup = (group: Group) => COLUMNS.filter((column) => column.group === group)
  const boxes: Partial<Record<Group, HTMLDivElement>> = {}
  const folds: Partial<Record<Group, Fold>> = {}
  let open = $state<Record<Group, boolean>>({ currencies: false, direction: false, status: false })
  let lastTable: CsvTable | undefined
  let area: HTMLElement | undefined

  $effect(() => {
    for (const group of GROUPS) {
      if (mustOpen(group, mapping, holds)) open[group] = true
    }
  })

  $effect(() => {
    const next = table
    if (next === lastTable) return
    const first = lastTable === undefined
    lastTable = next
    if (first) return
    const active = document.activeElement
    const holding = GROUPS.find((group) => boxes[group]?.contains(active))
    for (const group of GROUPS) open[group] = false
    if (holding !== undefined) folds[holding]?.focus()
  })

  function valueOf(role: Role): string {
    return mapping[role] ?? ''
  }

  function chose(event: Event & { currentTarget: HTMLSelectElement }) {
    onaccount(event.currentTarget.value)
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

  function sorted(word: string, went: boolean) {
    onmapping(sortStatus(mapping, word, went))
  }

  function feeIs(event: Event & { currentTarget: HTMLSelectElement }) {
    const feeOn = event.currentTarget.value
    if (feeOn === 'top' || feeOn === 'part') onmapping({ ...mapping, feeOn })
  }

  /** Opens the group holding `id` and puts the cursor on it. */
  export async function focus(id: string): Promise<void> {
    const target = area?.querySelector<HTMLElement>(`#${id}`)
    if (target == null) return
    const group = GROUPS.find((one) => boxes[one]?.contains(target))
    if (group !== undefined && !open[group]) {
      open[group] = true
      const box = boxes[group]
      if (box !== undefined) {
        await tick()
        while (box.querySelector('[inert]') !== null) {
          await new Promise((done) => requestAnimationFrame(() => done(null)))
        }
      }
    }
    target.focus()
  }
</script>

{#snippet picker(column: Column)}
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
{/snippet}

<section class="columns" bind:this={area}>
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

  {#each firstLine as column (column.role)}
    {@render picker(column)}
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
  {/if}

  {#each GROUPS as group (group)}
    <div class="group" bind:this={boxes[group]}>
      <Fold
        bind:this={folds[group]}
        summary={summaryOf(group, mapping)}
        bind:open={open[group]}
        held={mustOpen(group, mapping, holds)}
      >
        <div class="fields">
          {#each inGroup(group) as column (column.role)}
            {@render picker(column)}
          {/each}
          {#if group === 'currencies'}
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
          {:else if group === 'direction'}
            {#if mapping.direction !== undefined}
              <Direction
                {words}
                outWord={mapping.outWord}
                inWord={mapping.inWord}
                moveWord={mapping.moveWord}
                onword={word}
              />
            {/if}
          {:else if group === 'status'}
            {#if mapping.status !== undefined}
              <Status column={mapping.status} sorts={mapping.sorts} onsort={sorted} />
            {/if}
          {/if}
        </div>
      </Fold>
    </div>
  {/each}
</section>

<style>
  .columns,
  .fields {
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

  .group {
    grid-column: 1 / -1;
    min-width: 0;
  }

  .none {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--color-muted);
  }
</style>
