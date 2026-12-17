<script lang="ts">
  // The rates popover drawn alone, held open: a close does nothing, so a frame losing the focus
  // to another can't shut it. `rates` has one borrowed line and one missing, so every button the
  // foot has shows, and the scene's steps take it from there; `rates-many` a long week of both
  // beside sure rates; `rates-sure` sure rates alone, which a sure figure's own popover shows.
  import type { Guess } from '../shared/commands'
  import FixRates from '../renderer/rates/FixRates.svelte'
  import UsedRates from '../renderer/rates/UsedRates.svelte'
  import { guessKey, type UsedLine } from '../renderer/rates/guesses'
  import { SCENE_TODAY } from './fixture'
  import type { Stand } from './scenes'

  type Props = {
    /** Which lines the popover is drawn on. */
    stand: Stand
  }
  let { stand }: Props = $props()

  const borrowedEur: Guess = {
    date: '2026-10-23',
    currency: 'EUR',
    from: { date: '2026-10-22', rate: '1.5012' },
  }
  const missingNtd: Guess = { date: '2026-10-25', currency: 'NTD', from: null }

  const STANDS: Record<Stand, { lines: Guess[]; used: UsedLine[] }> = {
    rates: { lines: [borrowedEur, missingNtd], used: [] },
    'rates-many': {
      lines: [
        borrowedEur,
        { date: '2026-10-24', currency: 'EUR', from: { date: '2026-10-22', rate: '1.5012' } },
        missingNtd,
        { date: '2025-12-29', currency: 'JPY', from: null },
      ],
      used: [
        { date: '2026-10-20', currency: 'EUR', rate: '1.4987', mark: 'estimate' },
        { date: '2026-10-21', currency: 'EUR', rate: '1.5000', mark: 'mine' },
        { date: '2026-10-22', currency: 'JPY', rate: '0.0091', mark: 'estimate' },
        { date: '2026-10-22', currency: 'MXN', rate: '0.0742', mark: 'cost' },
      ],
    },
    'rates-sure': {
      lines: [],
      used: [
        { date: '2026-10-20', currency: 'EUR', rate: '1.4987', mark: 'estimate' },
        { date: '2026-10-21', currency: 'EUR', rate: '1.5000', mark: 'mine' },
        { date: '2026-10-22', currency: 'MXN', rate: '0.0742', mark: 'cost' },
      ],
    },
  }

  const { lines, used } = $derived(STANDS[stand])

  /** Rows behind the popover, as the Reports tree it hangs over, so glass has a window to show. */
  const BEHIND = [
    ['Food', '1,204.50'],
    ['Food: Coffee', '86.25'],
    ['Food: Groceries', '742.10'],
    ['Travel', '3,980.00'],
    ['Travel: Hotels', '2,410.00'],
    ['Travel: Trains', '318.40'],
    ['Home', '1,850.00'],
    ['Home: Rent', '1,600.00'],
    ['Fun', '412.75'],
    ['Fun: Museums', '96.00'],
    ['Health', '120.00'],
    ['Gifts', '255.30'],
  ]

  let anchor = $state<HTMLElement>()
</script>

<div class="stand">
  <span class="figure" bind:this={anchor}>10,000.00 NTD</span>
  <ul class="behind" aria-hidden="true">
    {#each BEHIND as [name, amount] (name)}
      <li><span>{name}</span><span class="figure">{amount} CAD</span></li>
    {/each}
  </ul>
  {#if anchor !== undefined && stand === 'rates-sure'}
    <UsedRates lines={used} {anchor} today={SCENE_TODAY} onclose={() => {}} />
  {:else if anchor !== undefined}
    <FixRates
      {lines}
      {used}
      {anchor}
      today={SCENE_TODAY}
      guessed={new Map(lines.map((line) => [guessKey(line), line]))}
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

  .behind {
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
    inline-size: 28rem;
  }

  .behind li {
    display: flex;
    justify-content: space-between;
    padding: var(--space-1) 0;
    border-block-end: var(--border-width) solid var(--color-rule);
  }

  .behind li:nth-child(3n + 1) {
    color: var(--color-accent);
    font-weight: var(--weight-label);
  }

  .figure {
    font-family: var(--font-figures);
  }
</style>
