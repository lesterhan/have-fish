<script lang="ts">
  import { comparedAt } from '@have-fish/core/spending'
  import { tick, untrack } from 'svelte'
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import Day from '../../parts/Day.svelte'
  import type { LedgerStore } from '../../ledger/ledger'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import FixRates from '../../rates/FixRates.svelte'
  import { type FigureAt, type FigureRates, guessedKeysOf, ratesFor } from '../../rates/guesses'
  import UsedRates from '../../rates/UsedRates.svelte'
  import {
    lastAfter,
    spendsBehind,
    spentOf,
    sumText,
    thisWeek,
    treeRows,
    type Week,
    weekAfter,
    weekSpending,
  } from './report'
  import Button from '../../parts/Button.svelte'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import SpendingTree from './SpendingTree.svelte'
  import WeekSpends from './WeekSpends.svelte'
  import type { SpendActions } from '../../ledger/spendActions'

  type Props = {
    hidden: boolean
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
    /** What a spend can do, shared with the others. */
    actions: SpendActions
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
  }
  let { hidden, ledger, actions, forgetTyping }: Props = $props()

  let week = $state.raw<Week>(thisWeek(todayIn()))
  /** The week, the week before it for each row's comparison, and the week's spends. */
  const spending = query(window.haveFish, ['report.spending', 'transaction.get'], weekSpending)
  spending.set(untrack(() => week))
  $effect(() => spending.start())
  $effect(() => spending.show(!hidden))
  const report = $derived($spending.value?.report ?? null)
  const earlier = $derived($spending.value?.earlier ?? null)
  /** The categories that are open in the tree, by name. */
  let opened = $state.raw<ReadonlySet<string>>(new Set())
  /** The tree's selected row, by its key. */
  let selectedKey = $state<string | null>(null)
  let error = $state<string | null>(null)

  /** The week's spends, and any with a draft: asked of main, never the store. */
  const transactions = $derived($spending.value?.spends ?? [])
  /** Why the lists or the report couldn't load, until they next do. */
  const unloaded = $derived.by(() => {
    const failure = $ledger.failure ?? $spending.failure
    return failure && wordsFor(failure)
  })
  /** The load failure I put away; a different one shows again. */
  let dismissed = $state<string | null>(null)
  /** A refusal stays until I put it away, as does a load failure. */
  const notice = $derived(error ?? (unloaded !== dismissed ? unloaded : null))

  function dismiss() {
    if (error !== null) error = null
    else dismissed = unloaded
  }
  /** A figure's rates popover, or null; raw, so its days cross to main as plain objects. */
  let rates = $state.raw<(FigureRates & { anchor: HTMLElement }) | null>(null)

  let tree: SpendingTree
  let list: WeekSpends

  const spent = $derived(report === null ? [] : spentOf(report))
  const beforeSpent = $derived(earlier === null ? [] : spentOf(earlier))
  const rows = $derived(treeRows(spent, beforeSpent, opened))
  /** The week's two sums, for the header line and the tree's foot. */
  const sums = $derived(comparedAt(spent, beforeSpent, ''))
  const picked = $derived(rows.find((r) => r.key === selectedKey))
  const shown = $derived(spendsBehind(transactions, spent, picked))

  /** The week's guesses, once the report has caught up: what an undo took back, a redo gives. */
  let guessedNow = $state.raw<ReadonlySet<string>>(new Set())
  /** Runs only the latest load's then, once caught up: an older load never sets the guesses. */
  const afterLoads = lastAfter(() => spending.caughtUp())
  $effect(() => {
    const bothWeeks = [...(report?.spent ?? []), ...(earlier?.spent ?? [])]
    void afterLoads(() => (guessedNow = guessedKeysOf(bothWeeks)))
  })

  // A row the tree no longer shows, as when the week moves: nothing is selected.
  $effect(() => {
    if (selectedKey !== null && !rows.some((r) => r.key === selectedKey)) selectedKey = null
  })

  const isThisWeek = $derived(week.start === thisWeek(todayIn()).start)
  const sumsLine = $derived(
    report === null || earlier === null
      ? ''
      : (isThisWeek ? copy.reports.sum.thisWeek : copy.reports.sum.another)(
          sumText(sums.total, sums.uncounted, report.currency),
          sumText(sums.before, sums.beforeUncounted, report.currency),
        ),
  )

  /** After a write: the lists, then the report, as they are now. */
  async function caughtUp() {
    await ledger.caughtUp()
    await spending.caughtUp()
  }

  /** R from the menu: the selected row's To becomes a path picker. */
  export function refile() {
    list.refile()
  }

  /** P from the menu: the open spend's postings, shown or hidden. */
  export function postings() {
    list.postings()
  }

  /** G from the menu: the selected row's guessed rates, unless a figure's rates are open. */
  export function fixGuesses() {
    if (rates === null) tree.fixSelected()
  }

  /** C from the menu or the palette: the list's amounts flip. */
  export function flipAmounts() {
    list.flipAmounts()
  }

  /** Coming here from another place: the tree. */
  export function focus() {
    tree.focus()
  }

  /** After an undo or redo: the report as it is now, with the spend that came back selected. */
  export async function show(id: string) {
    await caughtUp()
    list.select(id)
  }

  /** An undo or redo refused while this place is showing. */
  export function refused(words: string) {
    error = words
  }

  function goWeek(by: number) {
    week = weekAfter(week, by)
    spending.set(week)
  }

  /** A category opens or closes. */
  function toggle(category: string) {
    const next = new Set(opened)
    if (!next.delete(category)) next.add(category)
    opened = next
  }

  /** A guessed or converted figure clicked: its rates, for the popover. */
  function openFigure(anchor: HTMLElement, at: FigureAt) {
    rates = { anchor, ...ratesFor(at, report?.spent ?? [], earlier?.spent ?? [], rows) }
  }

  /** The popover closed, written or not: the tree takes the cursor back only when `back`. */
  async function closeFigure(back: boolean) {
    rates = null
    if (!back) return
    await tick()
    tree.focus()
  }

  /** A row picked: the first click selects it, and a second opens or closes it. */
  function pick(key: string) {
    const row = rows.find((r) => r.key === key)
    if (row === undefined) return
    if (row.key === selectedKey && row.opens) toggle(row.category)
    else selectedKey = key
  }

  /** Remove from the menu: the list's selected spend, gone. */
  export function remove() {
    return list.remove()
  }
</script>

<main class="reports" {hidden}>
  <div class="top">
    <Header title={copy.reports.title} line={sumsLine} />
    {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
  </div>

  <div class="week" role="group" aria-label={copy.reports.week.label}>
    <Button aria-label={copy.reports.week.before} onclick={() => goWeek(-1)}>
      {copy.reports.week.earlier}
    </Button>
    <p>
      {#if isThisWeek}<strong>{copy.reports.week.thisWeek}</strong>{/if}
      <span class="span">
        <Day date={week.start} until={week.end} />
      </span>
    </p>
    <Button aria-label={copy.reports.week.after} onclick={() => goWeek(1)}>
      {copy.reports.week.later}
    </Button>
  </div>

  <div class="left">
    <SpendingTree
      bind:this={tree}
      {rows}
      {sums}
      currency={report?.currency ?? null}
      thisWeek={isThisWeek}
      {selectedKey}
      onpick={pick}
      onselect={(key) => (selectedKey = key)}
      ontoggle={toggle}
      onfigure={openFigure}
      onflip={flipAmounts}
    />
    {#if rates?.kind === 'fix'}
      <FixRates
        anchor={rates.anchor}
        lines={rates.lines}
        used={rates.used}
        days={rates.days}
        today={todayIn()}
        guessed={guessedNow}
        onclose={closeFigure}
        {forgetTyping}
      />
    {:else if rates?.kind === 'used'}
      <UsedRates
        anchor={rates.anchor}
        lines={rates.lines}
        today={todayIn()}
        onclose={closeFigure}
      />
    {/if}
  </div>

  <div class="spends">
    <WeekSpends
      bind:this={list}
      {shown}
      rowPicked={picked !== undefined}
      {ledger}
      {actions}
      {report}
      onSaved={caughtUp}
      onrefused={refused}
    />
  </div>
</main>

<style>
  /* The tree on the left; the spends behind the row picked on the right, opening in place. */
  main {
    min-height: 0;
    overflow-y: auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto minmax(8rem, 1fr);
    grid-template-areas:
      'top top'
      'week week'
      'breakdown list';
    column-gap: var(--space-6);
    row-gap: var(--space-2);
    padding: var(--space-4);
  }

  main[hidden] {
    display: none;
  }

  .left {
    grid-area: breakdown;
    display: grid;
    align-content: start;
    gap: var(--space-2);
    min-height: 0;
    overflow-y: auto;
  }

  /* The list names its area `list`, as the ledger's grid has it: named here too, or the grid adds
     an empty column beside it and its rows decide how wide it is, and so whether From shows. */
  .spends {
    grid-area: list;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
    grid-template-areas: 'list' '.';
    min-height: 0;
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    main {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: none;
      grid-template-areas:
        'top'
        'week'
        'breakdown'
        'list';
      align-content: start;
      padding: var(--space-3);
    }
  }

  p {
    margin: 0;
  }

  .week {
    grid-area: week;
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .week p {
    display: flex;
    gap: var(--space-2);
  }

  .span {
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }

  .top {
    grid-area: top;
    display: grid;
    gap: var(--space-3);
  }
</style>
