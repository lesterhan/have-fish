<script lang="ts">
  // The arrivals the picked currency's cost comes from, beside the list: each with its day, what
  // arrived and what it cost, and marked where that cost is a guess.
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import { homeCurrency } from '../../home.svelte'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import Day from '../../parts/Day.svelte'
  import Money from '../../parts/Money.svelte'
  import Notice from '../../parts/Notice.svelte'
  import Pane from '../../parts/Pane.svelte'
  import { type CurrencyLine, loadCostRows, titleWords } from './currencies'

  type Props = {
    /** The currency picked in the list. */
    line: CurrencyLine
    /** Its tab is chosen, and Accounts showing. */
    shown: boolean
    /** In a narrow window, whether the pane is over the list. */
    open: boolean
    onback: () => void
  }
  let { line, shown, open, onback }: Props = $props()

  const words = copy.accounts.currencies.pane
  const rows = query(window.haveFish, ['report.costRows'], loadCostRows)
  /** The code picked: a write rebuilding the lines leaves it the same, so its query isn't asked again. */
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
</script>

<Pane label={words.label} {open} back={words.back} {onback}>
  {#snippet title()}{titleWords(line, homeCurrency.code)}{/snippet}

  {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
  <ol aria-label={words.rows}>
    {#each answered as row (row.id)}
      <li>
        <span
          ><Day date={row.date} />{' · '}{#if row.start}{words.start}{' · '}{/if}<Money
            of={row.got}
            code
          />{#if row.paid !== null}{' '}{words.for}{' '}<Money of={row.paid} code />{/if}{#if !row.costed}{' · '}<span
              class="guessed"
              data-look="guessed">{copy.accounts.currencies.unknown}</span
            >{/if}</span
        >
      </li>
    {/each}
  </ol>
</Pane>

<style>
  ol {
    display: grid;
    align-content: start;
    gap: var(--space-2);
    padding: 0;
    list-style: none;
  }

  .guessed {
    text-decoration: underline wavy var(--color-error);
  }
</style>
