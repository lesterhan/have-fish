<script lang="ts">
  // The arrivals the picked currency's cost comes from, beside the list: each with its day, what
  // arrived and what it cost or was worth, marked where that is a guess. A click or Enter on one
  // shows its transaction under it, with a way on to the Ledger. Under them, the rates the ledger
  // holds for it, by day. With no home currency, only its code.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { CostRowWire } from '../../../shared/commands'
  import { todayIn } from '../../format'
  import { homeCurrency } from '../../home.svelte'
  import Peek from '../../ledger/Peek.svelte'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import { kept } from '../../ledger/selection'
  import Day from '../../parts/Day.svelte'
  import Listbox from '../../parts/Listbox.svelte'
  import Money from '../../parts/Money.svelte'
  import Notice from '../../parts/Notice.svelte'
  import Pane from '../../parts/Pane.svelte'
  import DayRates from './DayRates.svelte'
  import Guessed from './Guessed.svelte'
  import { type CurrencyLine, costWords, loadCostRows } from './currencies'

  type Props = {
    /** The currency picked in the list. */
    line: CurrencyLine
    /** Its tab is chosen, and Accounts showing. */
    shown: boolean
    /** In a narrow window, whether the pane is over the list. */
    open: boolean
    onback: () => void
    /** Shows a transaction in the Ledger, selected, with the cursor there. */
    showInLedger: (id: string) => void
  }
  let { line, shown, open, onback, showInLedger }: Props = $props()

  const words = copy.accounts.currencies.pane
  const rows = query(window.haveFish, ['report.costRows'], loadCostRows)
  /** The code picked: a write leaves it the same, so the query isn't asked twice. */
  const code = $derived(line.currency)
  $effect(() => rows.set({ currency: code, date: todayIn() }))
  $effect(() => rows.start())
  $effect(() => rows.show(shown))

  /** The arrivals, once report.costRows answers; none until then. */
  const answered = $derived($rows.value?.rows ?? [])
  /** Why the rows couldn't load, until I put it away; a different failure shows again. */
  const unloaded = $derived($rows.failure && wordsFor($rows.failure))
  let dismissed = $state<string | null>(null)
  const notice = $derived(unloaded !== dismissed ? unloaded : null)

  function dismiss() {
    dismissed = unloaded
  }

  /** The row the keys are on, by its transaction's id: the first, until they move it. */
  let chosen = $state<string | null>(null)
  const active = $derived(kept(answered, chosen))
  /** The cost rows' list: it takes the cursor when the last day rate is removed. */
  let costs = $state<ReturnType<typeof Listbox<CostRowWire>>>()

  /** The cost row whose transaction shows under it, and that row; none while it's closed. */
  let peeking = $state<{ id: string; anchor: HTMLElement } | null>(null)

  /**
   * A cost row's transaction, shown under its row, brought into view first: a wheel may have
   * scrolled it out of what the list draws.
   */
  async function peek(id: string) {
    costs?.reveal()
    await tick()
    const anchor = document.getElementById(`cost-${id}`)
    if (anchor !== null) peeking = { id, anchor }
  }

  /** Closed from inside or to nothing: the cost rows take the cursor back. */
  function unpeek(back: boolean) {
    peeking = null
    if (back) costs?.focus()
  }

  /** Enter: the active row's transaction, shown under it as a click on it shows it. */
  function onkey(event: KeyboardEvent): boolean {
    if (event.key !== 'Enter' || active === null) return false
    event.preventDefault()
    void peek(active)
    return true
  }
</script>

<Pane label={words.label} {open} back={words.back} {onback} fill>
  {#snippet title()}{line.currency}{#if homeCurrency.code !== null}{' · '}<Guessed
          when={line.borrowed === true}>{costWords(line, homeCurrency.code)}</Guessed
        >{/if}{/snippet}

  {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
  {#if homeCurrency.code !== null}
    <div class="lists">
      <Listbox
        bind:this={costs}
        items={answered}
        idOf={(row) => row.id}
        {active}
        label={words.rows}
        idPrefix="cost"
        columns="minmax(0, 1fr)"
        {onkey}
        onactive={(id) => (chosen = id)}
        onpick={(id) => {
          chosen = id
          void peek(id)
        }}
      >
        {#snippet row(cost)}
          <span
            ><Day date={cost.date} />{' · '}{#if cost.start}{words.start}{' · '}{/if}<Money
              of={cost.got}
              code
            />{#if cost.worth}{' '}{words.worth}{' '}<Money of={cost.worth} code />{#if cost.worth.from !== null}{' · '}<Guessed
                  >{words.rateOf}{' '}<Day date={cost.worth.from} /></Guessed
                >{/if}{:else if cost.paid !== null}{' '}{words.for}{' '}<Money of={cost.paid} code />{/if}{#if !cost.costed}{' · '}<Guessed
                >{copy.accounts.currencies.unknown}</Guessed
              >{/if}</span
          >
        {/snippet}
      </Listbox>
      {#if peeking}
        <Peek
          id={peeking.id}
          anchor={peeking.anchor}
          onclose={unpeek}
          onledger={(id) => {
            peeking = null
            showInLedger(id)
          }}
        />
      {/if}
      <DayRates home={homeCurrency.code} {code} {shown} onemptied={() => costs?.focus()} />
    </div>
  {/if}
</Pane>

<style>
  /* The cost rows take their height, up to half of what's here; the day rates take the rest. */
  .lists {
    display: grid;
    grid-template-rows: fit-content(50%) minmax(0, 1fr);
    gap: var(--space-3);
    min-height: 0;
  }
</style>
