<script lang="ts">
  // A list of spends the window holds whole, each opening in its card: a report's or an import's.
  import { tick } from 'svelte'
  import { copy } from '../../copy'
  import type { ListedTransaction } from '../../shared/commands'
  import type { LedgerStore } from './ledger'
  import { toOf } from './picker'
  import { afterRemoving, kept } from './selection'
  import Empty from '../parts/Empty.svelte'
  import SpendCard from './SpendCard.svelte'
  import SpendList from './SpendList.svelte'
  import type { SpendActions } from './spendActions'
  import type { HomeFigure } from './amounts'
  type Props = {
    /** The spends behind the row picked, or the whole period's when none is. */
    shown: ListedTransaction[]
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
    /** What a spend can do, shared with the others. */
    actions: SpendActions
    /** The home's code and each spend's figure in it; none with no home. */
    home: { currency: string; figures: ReadonlyMap<string, HomeFigure> } | undefined
    /** The list's and card's labels, and what an empty list says when it does. */
    words: { list: string; card: string; empty?: string | undefined }
    /** Starts each row's ids, unique in the window. */
    idPrefix: string
    /** Starts each field's and chip's ids, unique in the window. */
    cardPrefix: string
    /** After a write: the lists, then the report, as they are now. */
    onSaved: () => Promise<void>
    /** A write refused: its words, for the place's notice. */
    onrefused: (words: string) => void
  }
  let {
    shown,
    ledger,
    actions,
    home,
    words,
    idPrefix,
    cardPrefix,
    onSaved,
    onrefused,
  }: Props = $props()
  let selectedId = $state<string | null>(null)
  /** The spend whose details I opened; they stay open while it's the one selected. */
  let openedId = $state<string | null>(null)
  /** Whether its amounts read in the home currency; false, what each spend was paid in. */
  let inHome = $state(false)
  /** The row the next selection falls back to while a save takes the selected row out. */
  let instead = $state<string | null>(null)
  let list: SpendList
  let card: SpendCard | undefined = $state()
  /** How its amounts read; none with no home, where there is nothing to flip to. */
  const reading = $derived(
    home === undefined
      ? undefined
      : { inHome, currency: home.currency, figures: home.figures, onflip: flipAmounts },
  )
  // For the card: the accounts a To can name.
  const payers = $derived($ledger.accounts)
  // The spend picked while it's still behind the line; else the fallback; else the newest.
  const current = $derived(kept(shown, selectedId, instead))
  const openedSpend = $derived(openedId !== null && openedId === current ? openedId : null)
  // Another row selected, the details close: a click selects, and only a second one opens.
  $effect(() => {
    if (openedId !== null && openedId !== current) openedId = null
  })
  const accountOptions = $derived(
    payers.map((a) => ({ id: a.id, name: a.name, hint: copy.accounts.kinds[a.kind] })),
  )
  /** Selects a row by hand, dropping the fallback a save left behind. */
  function pick(id: string) {
    selectedId = id
    instead = null
  }
  /** A save that may take the row out of the list: the row below stays the fallback. */
  async function afterSave(id: string, save: () => Promise<void>) {
    instead = afterRemoving(shown, id)
    await save()
    if (!shown.some((t) => t.id === id)) list.focus()
  }
  /** R on the selected row: its To picked by path, saved at once; undo takes it back. */
  async function saveRefile(t: ListedTransaction, typed: string): Promise<void> {
    let refusal: string | null = null
    await afterSave(t.id, async () => {
      const saved = await actions.refile(t, typed, (text) => toOf(accountOptions, text))
      if (saved.ok) await onSaved()
      else refusal = saved.words
    })
    if (refusal !== null) onrefused(refusal)
  }
  /** The card's onSaved: the same fallback and cursor hand-over as R's save. */
  async function cardSaved(): Promise<void> {
    if (openedId === null) return
    await afterSave(openedId, onSaved)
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
    if (shown.some((t) => t.id === id)) pick(id)
  }
  /** Puts the cursor on the list. */
  export function focus() {
    list.focus()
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
    instead = null
    await onSaved()
    if (wasOpen) list.focus()
  }
  async function open(focus: boolean) {
    selectedId = current
    instead = null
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
  label={words.list}
  {idPrefix}
  transactions={shown}
  selectedId={current}
  onselect={pick}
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
      label={words.card}
      idPrefix={cardPrefix}
      transaction={t}
      toOptions={accountOptions}
      loadPaths={() => ledger.paths()}
      onSaved={cardSaved}
      onclose={close}
      onremove={remove}
    />
  {/snippet}
</SpendList>
{#if words.empty !== undefined && shown.length === 0}
  <Empty>{words.empty}</Empty>
{/if}
