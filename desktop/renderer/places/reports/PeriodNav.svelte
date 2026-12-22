<script lang="ts">
  // The period's row: the week or month shown, the arrows, and the Week/Month switch.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'
  import Day from '../../parts/Day.svelte'
  import {
    isThisPeriod,
    periodAfter,
    switched,
    type Period,
    type PeriodKind,
  } from './report'

  type Props = {
    period: Period
    today: string
    onchange: (period: Period) => void
  }
  let { period, today, onchange }: Props = $props()

  const month = $derived(period.kind === 'month')
  const isThis = $derived(isThisPeriod(period, today))

  function go(by: number) {
    onchange(periodAfter(period, by))
  }

  function choose(kind: PeriodKind) {
    onchange(switched(period, kind, today))
  }
</script>

<div
  class="week"
  role="group"
  aria-label={month ? copy.reports.month.label : copy.reports.week.label}
>
  <Button
    aria-label={month ? copy.reports.month.before : copy.reports.week.before}
    onclick={() => go(-1)}
  >
    {month ? copy.reports.month.earlier : copy.reports.week.earlier}
  </Button>
  <p>
    {#if isThis}<strong>{month ? copy.reports.month.thisMonth : copy.reports.week.thisWeek}</strong
      >{/if}
    <span class="span">
      <Day date={period.start} until={period.end} />
    </span>
  </p>
  <Button
    aria-label={month ? copy.reports.month.after : copy.reports.week.after}
    onclick={() => go(1)}
  >
    {month ? copy.reports.month.later : copy.reports.week.later}
  </Button>
  <div class="by" role="group" aria-label={copy.reports.by.label}>
    <Button
      variant={month ? 'quiet' : 'plain'}
      aria-pressed={!month}
      onclick={() => choose('week')}>{copy.reports.by.week}</Button
    >
    <Button
      variant={month ? 'plain' : 'quiet'}
      aria-pressed={month}
      onclick={() => choose('month')}>{copy.reports.by.month}</Button
    >
  </div>
</div>

<style>
  .week {
    grid-area: week;
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .week p {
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
