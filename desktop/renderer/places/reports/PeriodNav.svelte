<script lang="ts">
  // The period's row: the week shown, and the buttons that move it a week back or on.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'
  import Day from '../../parts/Day.svelte'
  import { thisWeek, type Week, weekAfter } from './report'

  type Props = {
    week: Week
    today: string
    onchange: (week: Week) => void
  }
  let { week, today, onchange }: Props = $props()

  const isThisWeek = $derived(week.start === thisWeek(today).start)

  function goWeek(by: number) {
    onchange(weekAfter(week, by))
  }
</script>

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

  .span {
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }
</style>
