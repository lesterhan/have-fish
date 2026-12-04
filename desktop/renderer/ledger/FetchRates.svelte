<script lang="ts">
  // Fetch rates, as every place that fetches asks: with this computer's lookup on, a button that
  // fetches at once; off, a fold that says what a fetch sends and to whom, then Allow this once,
  // and Always allow, which turns lookup on first. What a fetch asks for is the caller's.
  import { onDestroy, onMount } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import Fold from '../parts/Fold.svelte'

  type Props = {
    /** A write or a fetch is on its way: every button waits, and Fetch says Fetching…. */
    busy: boolean
    /** The fetch itself, once allowed. */
    onfetch: () => Promise<void>
  }
  let { busy, onfetch }: Props = $props()

  /** Whether this computer's switch lets a fetch look rates up: off until main says it is on. */
  let lookUp = $state(false)
  let allow = $state<Button>()
  // Set as it goes: an answer that comes back now has nothing to show it.
  let gone = false

  onMount(() => {
    void askLookUp()
  })
  onDestroy(() => {
    gone = true
  })

  /** Asks main whether this computer looks rates up; the Fold shows until it answers. */
  async function askLookUp(): Promise<void> {
    const asked = await window.haveFish.invoke('settings.rates.get', {})
    if (gone) return
    lookUp = asked.ok && asked.value.on
  }

  /** Always allow: turns this computer’s lookup on, then fetches as Allow this once does. */
  async function always(): Promise<void> {
    if (busy) return
    const set = await window.haveFish.invoke('settings.rates.set', { on: true })
    if (gone) return
    lookUp = set.ok
    await onfetch()
  }

  /** The cursor on Fetch, or on Allow this once while the fold asks. */
  export function focus(): void {
    allow?.focus()
  }
</script>

{#if lookUp}
  <Button bind:this={allow} onclick={onfetch} disabled={busy}
    ><span class="swap">
      <span class:shown={!busy}>{copy.reports.fetch.open}</span>
      <span class:shown={busy}>{copy.reports.fetch.fetching}</span>
    </span>
    <span aria-hidden="true">{copy.reports.fetch.globe}</span></Button
  >
{:else}
  <Fold summary={`${copy.reports.fetch.open} ${copy.reports.fetch.globe}`}>
    <p>{copy.reports.fetch.from}</p>
    <p>{copy.reports.fetch.sent}</p>
    <ul class="data">
      {#each copy.reports.fetch.data as one (one)}<li>{one}</li>{/each}
    </ul>
    <div class="allow">
      <Button bind:this={allow} onclick={onfetch} disabled={busy}
        >{copy.reports.fetch.once}</Button
      >
      <Button onclick={always} disabled={busy}>{copy.reports.fetch.always}</Button>
    </div>
  </Fold>
{/if}

<style>
  p {
    margin: 0;
  }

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

  /* What a fetch sends, a bullet each, under the words that say so. */
  .data {
    display: block;
    margin: 0;
    padding: 0 0 0 var(--space-4);
    list-style: disc;
  }

  .data li {
    display: list-item;
  }

  .allow {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
