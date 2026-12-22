<script lang="ts">
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedTransaction, Values } from '../../../shared/commands'
  import type { LedgerStore } from '../../ledger/ledger'
  import { toOf } from '../../ledger/picker'
  import { afterRemoving, kept } from '../../ledger/selection'
  import Empty from '../../parts/Empty.svelte'
  import SpendCard from '../../ledger/SpendCard.svelte'
  import SpendList from '../../ledger/SpendList.svelte'
  import type { SpendActions } from '../../ledger/spendActions'
  import { homeFiguresOf, type PeriodKind, spentOf } from './report'

  type Props = {
    /** The spends behind the row picked, or the whole period's when none is. */
    shown: ListedTransaction[]
    /** Whether a row is picked: only then does an empty list say so. */
    rowPicked: boolean
    /** The kind of period shown, for what an empty list says. */
    kind: PeriodKind
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
    /** What a spend can do, shared with the others. */
    actions: SpendActions
    /** The week's report, for each spend's figure in the home currency. */
    report: Values['report.spending'] | null
    /** After a write: the lists, then the report, as they are now. */
    onSaved: () => Promise<void>
    /** A write refused: its words, for the place's notice. */
    onrefused: (words: string) => void
  }
  let { shown, rowPicked, kind, ledger, actions, report, onSaved, onrefused }: Props = $props()

  let selectedId = $state<string | null>(null)
  /** The spend whose details I opened; they stay open while it's the one selected. */
  let openedId = $state<string | null>(null)
  /** Whether its amounts read in the home currency; false, what each spend was paid in. */
  let inHome = $state(false)

  let list: SpendList
  let card: SpendCard | undefined = $state()

  /** How its amounts read; none with no home, where there is nothing to flip to. */
  const reading = $derived(
    report === null || report.currency === null
      ? undefined
      : {
          inHome,
          currency: report.currency,
          figures: homeFiguresOf(spentOf(report), report.currency),
          onflip: flipAmounts,
        },
  )

  // For the card: the accounts a To can name.
  const payers = $derived($ledger.accounts)
  // The spend picked while it's still behind the line; else the newest that is.
  const current = $derived(kept(shown, selectedId))
  const openedSpend = $derived(openedId !== null && openedId === current ? openedId : null)

  // Another row selected, the details close: a click selects, and only a second one opens.
  $effect(() => {
    if (openedId !== null && openedId !== current) openedId = null
  })

  const accountOptions = $derived(
    payers.map((a) => ({ id: a.id, name: a.name, hint: copy.accounts.kinds[a.kind] })),
  )

  /** R on the selected row: its To picked by path, saved at once; undo takes it back. */
  async function saveRefile(t: ListedTransaction, typed: string): Promise<void> {
    const saved = await actions.refile(t, typed, (text) => toOf(accountOptions, text))
    if (!saved.ok) {
      onrefused(saved.words)
      return
    }
    await onSaved()
  }

  /** R from the menu: an open card's into chip, else the selected row's To as a path picker. */
  export function refile() {
    if (card?.refile() !== true) list.refile()
  }

  /** C, the heading or the menu: the list's amounts as paid, or in the home currency. */
  export function flipAmounts() {
    if (reading !== undefined) inHome = !inHome
  }

  /** P from the menu: the open spend's postings, shown or hidden. */
  export function postings() {
    card?.togglePostings()
  }

  /** After an undo or redo, once caught up: the spend that came back, selected if it's here. */
  export function select(id: string) {
    if (shown.some((t) => t.id === id)) selectedId = id
  }

  let removing = false

  /** The selected spend, gone; selection moves to the next one behind the line. */
  export async function remove() {
    const id = current
    if (id === null || removing) return
    removing = true
    const next = afterRemoving(shown, id)
    const removed = await actions.remove(id)
    removing = false
    if (!removed.ok) {
      onrefused(removed.words)
      return
    }
    const wasOpen = openedSpend === id
    selectedId = next
    await onSaved()
    if (wasOpen) list.focus()
  }

  async function open(focus: boolean) {
    openedId = current
    if (!focus) return
    await tick()
    card?.focus()
  }

  /** Esc with no chip open: the details close, and the row stays selected. */
  function close() {
    openedId = null
    list.focus()
  }
</script>

<SpendList
  bind:this={list}
  label={copy.reports.spends.label}
  idPrefix="reported"
  transactions={shown}
  selectedId={current}
  onselect={(id) => (selectedId = id)}
  opened={openedSpend}
  onopen={open}
  oncardkey={(event) => card?.keydown(event) ?? false}
  onclose={close}
  onremove={remove}
  onrefile={saveRefile}
  loadPaths={() => ledger.paths()}
  {reading}
>
  {#snippet details(t: ListedTransaction)}
    <SpendCard
      bind:this={card}
      {actions}
      label={copy.reports.card.label}
      idPrefix="report-pane"
      transaction={t}
      toOptions={accountOptions}
      loadPaths={() => ledger.paths()}
      {onSaved}
      onclose={close}
      onremove={remove}
    />
  {/snippet}
</SpendList>
{#if rowPicked && shown.length === 0}
  <Empty>{kind === 'month' ? copy.reports.spends.nothingMonth : copy.reports.spends.nothing}</Empty>
{/if}
