<script lang="ts">
  // A day's band in the ledger: its day and net, and beside them its balance checks; a click
  // on a check is the Ledger's.
  import { copy } from '../../copy'
  import type { DayNet } from '../../shared/commands'
  import Band from '../parts/Band.svelte'
  import Money from '../parts/Money.svelte'
  import Path from '../parts/Path.svelte'

  type Props = {
    /** `YYYY-MM-DD`. */
    date: string
    /** Asked again by a list on each change, so a day past midnight reads right. */
    today: string
    /** What the day came to and its checks; undefined until its page arrives. */
    day: DayNet | undefined
  }
  let { date, today, day }: Props = $props()
</script>

{#snippet beside()}
  {#if day && day.checks.length > 0}
    <span class="checks">
      {#each day.checks as check (check.id)}
        <span data-check={check.id} data-off={check.off === null ? undefined : ''}>
          <Path path={check.path} />
          <Money of={{ amount: check.amount, currency: check.currency }} code />
          {#if check.off === null}
            {copy.spends.check.matches}
          {:else}
            {copy.spends.check.ledger}
            <Money of={{ amount: check.held, currency: check.currency }} code />
            <Money of={{ amount: check.off, currency: check.currency }} code />
            {copy.spends.check.off}
          {/if}
        </span>
      {/each}
    </span>
  {/if}
{/snippet}

<Band {date} {today} net={day?.net} beside={beside} />

<style>
  .checks {
    display: flex;
    align-items: center;
    flex: 0 1 auto;
    min-width: 0;
    gap: var(--space-3);
    overflow: hidden;
    white-space: nowrap;
  }

  .checks > span {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .checks > span:not([data-off]) {
    flex-shrink: 1000;
    min-inline-size: 5ch;
  }

  .checks > span[data-off] {
    color: var(--color-error);
  }
</style>
