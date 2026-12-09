<script lang="ts">
  // The rates popover drawn alone, held open: a close does nothing, so a frame losing the focus
  // to another can't shut it. One borrowed line and one missing, so every button the foot has
  // shows; the scene's steps take it from there.
  import type { Guess } from '../shared/commands'
  import FixRates from '../renderer/places/reports/FixRates.svelte'
  import { guessKey } from '../renderer/places/reports/report'
  import { SCENE_TODAY } from './fixture'

  const lines: Guess[] = [
    { date: '2026-10-23', currency: 'EUR', from: { date: '2026-10-22', rate: '1.5012' } },
    { date: '2026-10-25', currency: 'NTD', from: null },
  ]
  const days = lines.map(({ date, currency }) => ({ date, currency }))

  let anchor = $state<HTMLElement>()
</script>

<div class="stand">
  <span class="figure" bind:this={anchor}>10,000.00 NTD</span>
  {#if anchor !== undefined}
    <FixRates
      {lines}
      {days}
      used={[]}
      {anchor}
      today={SCENE_TODAY}
      guessed={new Set(days.map(guessKey))}
      onclose={() => {}}
      forgetTyping={() => {}}
    />
  {/if}
</div>

<style>
  /* Where a guessed figure sits in the tree: the popover hangs from it, with room below. */
  .stand {
    position: relative;
    padding: var(--space-4);
  }

  .figure {
    font-family: var(--font-figures);
  }
</style>
