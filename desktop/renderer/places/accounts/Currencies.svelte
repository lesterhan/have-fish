<script lang="ts">
  // The Currencies tab: the home currency's line, then a line for each currency I hold.
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import { homeCurrency } from '../../home.svelte'
  import type { LedgerStore } from '../../ledger/ledger'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import Notice from '../../parts/Notice.svelte'
  import { currencyLines, lineWords, loadCosts } from './currencies'

  type Props = {
    shown: boolean
    ledger: LedgerStore
  }
  let { shown, ledger }: Props = $props()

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
<ol aria-label={copy.accounts.currencies.label}>
  <li>{copy.accounts.currencies.home(homeCurrency.code)}</li>
  {#if answered !== null && lines.length === 0}
    <li>{copy.accounts.currencies.none}</li>
  {:else}
    {#each lines as line (line.currency)}
      <li>{lineWords(line, homeCurrency.code)}</li>
    {/each}
  {/if}
</ol>

<style>
  ol {
    display: grid;
    align-content: start;
    gap: var(--space-2);
    padding: 0;
  }
</style>
