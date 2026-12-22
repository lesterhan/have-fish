<script lang="ts">
  // The period's row: the week or month shown, its arrows, and the Week/Month switch.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'
  import Day from '../../parts/Day.svelte'
  import {
    choosePeriod,
    PERIOD_KINDS,
    PERIODS,
    periodAfter,
    type Period,
    type PeriodKind,
  } from './report'

  type Props = {
    period: Period
    today: string
    isThis: boolean
    onchange: (period: Period) => void
  }
  let { period, today, isThis, onchange }: Props = $props()

  const words = $derived(PERIODS[period.kind].words)

  function go(by: number) {
    onchange(periodAfter(period, by))
  }

  function choose(kind: PeriodKind) {
    const next = choosePeriod(period, kind, today)
    if (next !== null) onchange(next)
  }
</script>

<div class="period">
  <div class="shown" role="group" aria-label={words.label}>
    <Button aria-label={words.before} onclick={() => go(-1)}>{words.earlier}</Button>
    <p>
      {#if isThis}<strong>{words.thisOne}</strong>{/if}
      <span class="span">
        <Day date={period.start} until={period.end} />
      </span>
    </p>
    <Button aria-label={words.after} onclick={() => go(1)}>{words.later}</Button>
  </div>
  <div class="by" role="group" aria-label={copy.reports.by.label}>
    {#each PERIOD_KINDS as kind (kind)}
      <Button
        variant={kind === period.kind ? 'plain' : 'quiet'}
        aria-pressed={kind === period.kind}
        onclick={() => choose(kind)}>{PERIODS[kind].words.button}</Button
      >
    {/each}
  </div>
</div>

<style>
  .period {
    grid-area: period;
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .shown {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .shown p {
    display: flex;
    gap: var(--space-2);
    margin: 0;
  }

  .by {
    display: flex;
    gap: var(--space-2);
  }

  .span {
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }
</style>
