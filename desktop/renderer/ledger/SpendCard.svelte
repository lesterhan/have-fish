<script lang="ts">
  // A spend's details, open under its row, as the sentence they read as: Paid [amount] at [what
  // for] from [account] on [day] into [where]. Each part is a chip; click it or Tab to it and
  // press Enter, and it becomes its editor in place. Enter saves it at once (undo takes it back),
  // and Esc puts it back. A spend that moves more than one amount is read only: its chips are
  // locked, and a second line says where each part came from.
  import { type Snippet, tick } from 'svelte'
  import { copy } from '../../copy'
  import type { ListedPath, ListedTransaction } from '../../shared/commands'
  import {
    canOpen,
    cardKey,
    closed,
    committing,
    flashed,
    opened,
    putBack as puttingBack,
    refused as refusing,
    saved as savedChip,
    sending,
  } from './chips'
  import { moment, understood } from '../format'
  import Button from '../parts/Button.svelte'
  import Card from '../parts/Card.svelte'
  import Chip from '../parts/Chip.svelte'
  import Day from '../parts/Day.svelte'
  import Hint from '../parts/Hint.svelte'
  import { type Option, toOf } from './picker'
  import PathPicker from './PathPicker.svelte'
  import Postings from './Postings.svelte'
  import { provenanceOf } from './postings'
  import { type Changable, chipIdOf, IN_FIGURES } from './sentence'
  import type { SpendActions } from './spendActions'
  import SpendSentence from './SpendSentence.svelte'

  type Props = {
    /** What a spend can do: the place's. */
    actions: SpendActions
    transaction: ListedTransaction
    /** What its To can name as an account: one of mine, by id. */
    toOptions: (Option & { hint: string })[]
    /** Every path, with its last use; the ledger reads it once per change. */
    loadPaths: () => Promise<ListedPath[]>
    /** After a chip saves: the places catch their lists up. */
    onSaved: () => Promise<void>
    /** Esc when no chip is open: the details close. */
    onclose: () => void
    /** No "are you sure?": Undo takes it back. */
    onremove: () => void
    /** What it's called, where there's more than one list of spends. */
    label?: string
    /** Starts its fields' ids, unique in the window. */
    idPrefix?: string
  }
  let {
    actions,
    transaction,
    toOptions,
    loadPaths,
    onSaved,
    onclose,
    onremove,
    label = copy.spends.card.label,
    idPrefix = 'pane',
  }: Props = $props()

  const words = copy.spends.card
  /** The chip being changed, what its editor holds, and the one just saved: `chips.ts`'s rules. */
  let chip = $state(closed)
  /** Whether the postings show as text. */
  let postingsOpen = $state(false)

  const meant = $derived(chip.part === 'date' ? understood(chip.value) : null)
  /** Where it came from, when, and on which computer; its file set in the code face. */
  const originParts = $derived(provenanceOf(transaction.origin, moment))


  const fieldId = (part: string) => `${idPrefix}-${part}`
  const chipId = (part: string) => chipIdOf(idPrefix, part)
  const refused = (part: Changable) => (chip.part === part ? chip.error : null)

  export function focus() {
    document.getElementById(chipId('description'))?.focus()
  }

  function focusChip(part: Changable) {
    void tick().then(() => document.getElementById(chipId(part))?.focus())
  }

  /** Clicking a chip, or Enter on it: its editor in place, holding what's saved. */
  function open(part: Changable) {
    chip = opened(chip, transaction, part)
    if (chip.part === part) void tick().then(() => document.getElementById(fieldId(part))?.focus())
  }

  /** R while the details are open: the into chip, changing, rather than a field in the row. */
  export function refile(): boolean {
    if (chip.part === null && canOpen(transaction, 'to')) open('to')
    return chip.part === 'to'
  }

  /** Enter: saves the chip at once. A refusal keeps it open, underlined, with why. */
  async function commit() {
    const next = committing(chip, transaction, (typed) => toOf(toOptions, typed))
    if (next === null) return
    if ('unchanged' in next) {
      chip = puttingBack(chip)
      focusChip(next.unchanged)
      return
    }
    const part = chip.part
    chip = sending(chip)
    const saved = await actions.edit(next.send, transaction)
    if (!saved.ok) {
      // The chip that was being changed stays open; focus stays in its editor to fix it.
      chip = refusing(chip, saved.words)
      return
    }
    chip = savedChip(chip)
    await onSaved()
    if (part !== null) focusChip(part)
  }

  /** Esc on an open chip: what was typed goes back and the chip closes. */
  function putBack() {
    const part = chip.part
    chip = puttingBack(chip)
    if (part !== null) focusChip(part)
  }

  /** The postings, shown or hidden: P, or the button under them. */
  export function togglePostings() {
    postingsOpen = !postingsOpen
  }

  /** The card's keys when the cursor is outside it: on its row, or elsewhere in its place. */
  export function keydown(event: KeyboardEvent): boolean {
    onkeydown(event)
    return event.defaultPrevented
  }

  function onkeydown(event: KeyboardEvent) {
    const key = cardKey(chip, event)
    if (key === 'commit') void commit()
    else if (key === 'cancel' && chip.part !== null) putBack()
    else if (key === 'cancel' && postingsOpen) postingsOpen = false
    else if (key === 'cancel') onclose()
    else if (key === 'postings') togglePostings()
    else if (key === 'refile') refile()
    if (key !== null) event.preventDefault()
  }
</script>

<Card {label} {onkeydown}>
  <SpendSentence {transaction} {idPrefix} {openable} />

  {#if postingsOpen}
    <Postings {transaction} />
  {/if}

  {#snippet where()}
    <span>
      {#each originParts as part, i (i)}
        {#if part.code}<code>{part.text}</code>{:else}{part.text}{/if}
      {/each}
    </span>
  {/snippet}

  {#snippet foot()}
    <Button
      variant="quiet"
      action="postings"
      aria-expanded={postingsOpen}
      onclick={togglePostings}
    >
      {words.postings}
    </Button>
    <Button variant="quiet" key={words.esc} onclick={onclose}>{words.close}</Button>
    <Button variant="quiet" danger action="remove" onclick={onremove}>{words.remove}</Button>
  {/snippet}
</Card>

{#snippet openable(name: Changable, face: Snippet)}
  {@const editor = {
    amount: amountEditor,
    description: descriptionEditor,
    date: dateEditor,
    from: fromEditor,
    to: toEditor,
    charged: chargedEditor,
  }[name]}
  <Chip
    id={chipId(name)}
    label={words.chip[name]}
    figures={IN_FIGURES.has(name)}
    changing={chip.part === name}
    saved={chip.justSaved === name}
    error={refused(name)}
    onopen={() => open(name)}
    onflashed={() => (chip = flashed(chip, name))}
    {editor}
  >
    {@render face()}
  </Chip>
  <!-- R's hint sits by the chip it changes, as it sits by To in a closed row. -->
  {#if name === 'to' && chip.part === null}<Hint
      action="refile"
      icon="folder-symlink"
      word={copy.spends.list.refile}
      small
    />{/if}
{/snippet}

{#snippet amountEditor()}
  <span class="money">
    <input
      id={fieldId('amount')}
      name="amount"
      bind:value={chip.value}
      inputmode="decimal"
      autocomplete="off"
      maxlength="64"
      aria-invalid={refused('amount') !== null}
    />
  </span>
{/snippet}

{#snippet descriptionEditor()}
  <input
    id={fieldId('description')}
    name="description"
    bind:value={chip.value}
    autocomplete="off"
    maxlength="500"
    aria-invalid={refused('description') !== null}
  />
{/snippet}

{#snippet dateEditor()}
  <span class="day">
    <input
      id={fieldId('date')}
      name="date"
      bind:value={chip.value}
      autocomplete="off"
      maxlength="10"
      aria-invalid={refused('date') !== null}
      aria-describedby={`${fieldId('date')}-note`}
    />
    <span id={`${fieldId('date')}-note`}>{#if meant}<Day date={meant} />{/if}</span>
  </span>
{/snippet}

{#snippet toEditor()}
  <PathPicker
    id={fieldId('to')}
    name="to"
    mode="to"
    {loadPaths}
    bind:text={chip.value}
    placeholder={copy.spends.write.unsorted}
    listLabel={copy.spends.write.toList}
    invalid={refused('to') !== null}
    onpicked={() => void commit()}
    newOption={copy.spends.write.newCategory}
  />
{/snippet}

{#snippet fromEditor()}
  <PathPicker
    id={fieldId('from')}
    name="from"
    mode="source"
    {loadPaths}
    bind:text={chip.value}
    placeholder={copy.spends.write.source}
    listLabel={copy.spends.write.sourceList}
    invalid={refused('from') !== null}
    onpicked={() => void commit()}
    newOption={copy.spends.write.newIncome}
  />
{/snippet}

{#snippet chargedEditor()}
  <span class="money">
    <input
      id={fieldId('charged')}
      name="charged"
      bind:value={chip.value}
      inputmode="decimal"
      autocomplete="off"
      maxlength="64"
      aria-invalid={refused('charged') !== null}
    />{transaction.charged?.currency}
  </span>
{/snippet}

<style>
  .money,
  .day {
    display: inline-flex;
    align-items: baseline;
    gap: var(--space-1);
  }
</style>
