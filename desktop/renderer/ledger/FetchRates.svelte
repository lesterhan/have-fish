<script lang="ts">
  // Fetch rates, as every place that fetches asks: with this computer's lookup on, a button that
  // fetches at once; off, a fold that says what a fetch sends and to whom, then Allow this once,
  // and Always allow, which turns lookup on first. With onask, off is a button too, and the caller
  // asks. What a fetch asks for is the caller's.
  import { onDestroy, onMount } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import { showToast } from '../parts/toast'
  import Fold from '../parts/Fold.svelte'
  import FetchSends from './FetchSends.svelte'

  type Props = {
    /** A write or a fetch is on its way: every button waits, and Fetch says Fetching…. */
    busy: boolean
    /** The fetch itself, once allowed. */
    onfetch: () => Promise<void>
    /** Given, lookup off asks in the caller's place rather than in a fold. */
    onask?: (() => void) | undefined
  }
  let { busy, onfetch, onask }: Props = $props()

  /** Whether this computer's switch lets a fetch look rates up: off until main says it is on. */
  let lookUp = $state(false)
  // Set as it goes: an answer that comes back now has nothing to show it.
  let gone = false

  onMount(() => {
    void askLookUp()
  })
  onDestroy(() => {
    gone = true
  })

  /**
   * Asks main whether this computer looks rates up; off (the Fold, or with onask the asking
   * button) until it answers.
   */
  async function askLookUp(): Promise<void> {
    const asked = await window.haveFish.invoke('settings.rates.get', {})
    if (gone) return
    lookUp = asked.ok && asked.value.on
  }

  /** Always allow: turns this computer’s lookup on, then fetches as Allow this once does. */
  async function always(): Promise<void> {
    if (busy) return
    const set = await window.haveFish.invoke('settings.rates.set', { on: true })
    if (set.ok) showToast(copy.reports.fetch.allowed)
    if (gone) return
    lookUp = set.ok
    await onfetch()
  }
</script>

{#if lookUp || onask !== undefined}
  <Button onclick={lookUp ? onfetch : onask} disabled={busy} data-asks={lookUp ? undefined : true}
    ><span class="swap">
      <span class:shown={!busy}
        >{lookUp ? copy.reports.fetch.open : copy.reports.fetch.question}</span
      >
      <span class:shown={busy}>{copy.reports.fetch.fetching}</span>
    </span>
    <span aria-hidden="true">{copy.reports.fetch.globe}</span></Button
  >
{:else}
  <Fold summary={`${copy.reports.fetch.question} ${copy.reports.fetch.globe}`}>
    <FetchSends />
    <div class="allow">
      <Button onclick={onfetch} disabled={busy}
        >{copy.reports.fetch.once}</Button
      >
      <Button onclick={always} disabled={busy}>{copy.reports.fetch.always}</Button>
    </div>
  </Fold>
{/if}

<style>
  /* Both words in one cell, the other hidden, so Fetching… doesn't change the button's width. */
  .swap {
    display: grid;
  }

  .swap > span {
    grid-area: 1 / 1;
    visibility: hidden;
  }

  .swap > .shown {
    visibility: visible;
  }

  .allow {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
