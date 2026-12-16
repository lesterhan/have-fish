<script lang="ts">
  // The Currencies tab: the home currency's line, or why there is none, and a line for each
  // currency I hold, with the list and the picked one's pane beside them.
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import { homeCurrency } from '../../home.svelte'
  import type { LedgerStore } from '../../ledger/ledger'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import Empty from '../../parts/Empty.svelte'
  import Notice from '../../parts/Notice.svelte'
  import CurrencyList from './CurrencyList.svelte'
  import { currencyLines, loadCosts } from './currencies'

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

  function dismiss() {
    dismissed = unloaded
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
    <CurrencyList {lines} {shown} {showInLedger} />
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

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    .tab {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'head'
        'list';
    }
  }
</style>
