<script lang="ts">
  // Reports' spends beside the tree: the report's figures and words, on the list held whole.
  import { copy } from '../../../copy'
  import type { ListedTransaction, Values } from '../../../shared/commands'
  import type { Reading } from '../../ledger/amounts'
  import type { LedgerStore } from '../../ledger/ledger'
  import HeldSpends from '../../ledger/HeldSpends.svelte'
  import type { SpendActions } from '../../ledger/spendActions'
  import { homeFiguresOf, PERIODS, type PeriodKind, spentOf } from './report'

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
    /** The period's report, for each spend's figure in the home currency. */
    report: Values['report.spending'] | null
    /** After a write: the lists, then the report, as they are now. */
    onSaved: () => Promise<void>
    /** A write refused: its words, for the place's notice. */
    onrefused: (words: string) => void
  }
  let { shown, rowPicked, kind, ledger, actions, report, onSaved, onrefused }: Props = $props()

  let held: HeldSpends
  /** Whether its amounts read in the home currency; false, what each spend was paid in. */
  let inHome = $state(false)

  /** How its amounts read; none with no home, where there is nothing to flip to. */
  const reading = $derived<Reading | undefined>(
    report === null || report.currency === null
      ? undefined
      : {
          inHome,
          currency: report.currency,
          figures: homeFiguresOf(spentOf(report), report.currency),
          onflip: flipAmounts,
        },
  )

  /** R from the menu: an open card's into chip, else the selected row's To as a path picker. */
  export function refile() {
    held.refile()
  }

  /** C, the heading or the menu: the list's amounts as paid, or in the home currency. */
  export function flipAmounts() {
    if (reading !== undefined) inHome = !inHome
  }

  /** P from the menu: the open spend's postings, shown or hidden. */
  export function postings() {
    held.postings()
  }

  /** After an undo or redo, once caught up: the spend that came back, selected if it's here. */
  export function select(id: string) {
    held.select(id)
  }

  /** The selected spend, gone; selection moves to the next one behind the line. */
  export function remove() {
    return held.remove()
  }
</script>

<HeldSpends
  bind:this={held}
  {shown}
  {ledger}
  {actions}
  {reading}
  words={{ list: copy.reports.spends.label, card: copy.reports.card.label, empty: rowPicked ? PERIODS[kind].words.nothing : undefined }}
  idPrefix="reported"
  cardPrefix="report-pane"
  {onSaved}
  {onrefused}
/>
