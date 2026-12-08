<script lang="ts">
  // The Currencies tab: the home currency's line, or why there is none, a line for each currency I
  // hold, and the arrivals the picked line's cost comes from.
  import { onMount, untrack } from 'svelte'
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import { homeCurrency } from '../../home.svelte'
  import type { LedgerStore } from '../../ledger/ledger'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import { kept } from '../../ledger/selection'
  import { NARROW } from '../../narrow'
  import Empty from '../../parts/Empty.svelte'
  import Listbox from '../../parts/Listbox.svelte'
  import Notice from '../../parts/Notice.svelte'
  import CurrencyPane from './CurrencyPane.svelte'
  import Guessed from './Guessed.svelte'
  import { type CurrencyLine, costWords, currencyLines, heldWords, loadCosts } from './currencies'

  type Props = {
    shown: boolean
    ledger: LedgerStore
    /** Shows a transaction in the Ledger, selected, with the cursor there. */
    showInLedger: (id: string) => void
  }
  let { shown, ledger, showInLedger }: Props = $props()

  const costs = query(window.haveFish, ['report.costs'], loadCosts)
  costs.set(todayIn())
  $effect(() => costs.start())
  $effect(() => costs.show(shown))

  /** Each currency's rate, once report.costs answers; null until then. */
  const answered = $derived($costs.value?.costs ?? null)
  const lines = $derived(
    answered === null ? [] : currencyLines($ledger.accounts, homeCurrency.code, answered),
  )
  /** Why the rates couldn't load, until I put it away; a different failure shows again. */
  const unloaded = $derived($costs.failure && wordsFor($costs.failure))
  let dismissed = $state<string | null>(null)
  const notice = $derived(unloaded !== dismissed ? unloaded : null)

  /** The currency picked, by its code, and in a narrow window whether the pane is over the list. */
  let picked = $state<string | null>(null)
  let open = $state(false)
  let list = $state<ReturnType<typeof Listbox<CurrencyLine>>>()

  const line = $derived(lines.find((one) => one.currency === picked))

  // Each load of the rates: the pick stays where it can, and the first currency until one is.
  $effect(() => {
    const now = lines
    untrack(() => {
      picked = kept(
        now.map((one) => ({ id: one.currency })),
        picked,
      )
    })
  })

  onMount(() => {
    const narrow = matchMedia(NARROW)
    const widened = () => {
      if (!narrow.matches) open = false
    }
    narrow.addEventListener('change', widened)
    return () => narrow.removeEventListener('change', widened)
  })

  function dismiss() {
    dismissed = unloaded
  }

  function onkey(event: KeyboardEvent): boolean {
    if (event.key !== 'Enter') return false
    event.preventDefault()
    open = matchMedia(NARROW).matches
    return true
  }

  function closePane() {
    open = false
    list?.focus()
  }
</script>

{#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
<div class="tab">
  <div class="head">
    <p>{homeCurrency.code === null
        ? copy.accounts.currencies.noHome
        : copy.accounts.currencies.home(homeCurrency.code)}</p>
    {#if answered !== null && lines.length === 0 && homeCurrency.code !== null}
      <Empty>{copy.accounts.currencies.none}</Empty>
    {/if}
  </div>
  {#if lines.length > 0}
    <div class="list">
      <Listbox
        bind:this={list}
        items={lines}
        idOf={(one) => one.currency}
        active={picked}
        label={copy.accounts.currencies.label}
        idPrefix="currency"
        columns="minmax(0, 1fr)"
        {onkey}
        onactive={(code) => (picked = code)}
        onpick={(code) => {
          picked = code
          open = matchMedia(NARROW).matches
        }}
      >
        {#snippet row(one)}<span
            >{heldWords(one)}{#if homeCurrency.code !== null}{' · '}<Guessed
                when={one.borrowed === true}>{costWords(one, homeCurrency.code)}</Guessed
              >{/if}</span
          >{/snippet}
      </Listbox>
    </div>
    <div class="pane">
      {#if line}
        {#key picked}
          <CurrencyPane {line} {shown} {open} onback={closePane} {showInLedger} />
        {/key}
      {/if}
    </div>
  {/if}
</div>

<style>
  .tab {
    min-height: 0;
    block-size: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(16rem, 24rem);
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas:
      'head pane'
      'list pane';
    gap: var(--space-2) var(--space-6);
  }

  .head {
    grid-area: head;
    display: grid;
    align-content: start;
    gap: var(--space-2);
  }

  .list {
    grid-area: list;
    display: grid;
    min-height: 0;
  }

  .pane {
    grid-area: pane;
    display: grid;
    min-height: 0;
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    .tab {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'head'
        'list';
    }

    /* The pane slides over the list, out of the grid. */
    .pane {
      display: contents;
    }
  }
</style>
