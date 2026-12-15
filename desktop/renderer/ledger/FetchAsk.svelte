<script lang="ts">
  // The guessed rates popover's ask before a fetch, filling it: what a fetch sends, then Allow
  // this once, Always allow, which turns lookup on first, and Nevermind. Escape is Nevermind.
  import { onDestroy, onMount } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import { showToast } from '../parts/toast'
  import FetchSends from './FetchSends.svelte'

  type Props = {
    /** Allowed once: the caller goes back where it was opened, and fetches. */
    onallow: () => void
    /** Nevermind, or Escape: the caller goes back where it was opened, fetching nothing. */
    onback: () => void
  }
  let { onallow, onback }: Props = $props()

  let root: HTMLDivElement | undefined
  // Set as it goes: a popover closed while the switch was set fetches nothing.
  let gone = false

  onMount(() => {
    root?.focus()
    root?.addEventListener('keydown', keydown)
    return () => root?.removeEventListener('keydown', keydown)
  })
  onDestroy(() => {
    gone = true
  })

  /** Escape here is Nevermind, one level back: the popover's own dismiss never sees it. */
  function keydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onback()
  }

  /** Always allow: turns this computer’s lookup on, then fetches as Allow this once does. */
  async function always(): Promise<void> {
    const set = await window.haveFish.invoke('settings.rates.set', { on: true })
    if (set.ok) showToast(copy.reports.fetch.allowed)
    if (gone) return
    onallow()
  }
</script>

<div
  class="ask"
  data-ask
  role="group"
  aria-label={copy.reports.fetch.question}
  aria-describedby="fetch-ask-words"
  tabindex="-1"
  bind:this={root}
>
  <div class="words" id="fetch-ask-words"><FetchSends /></div>
  <div class="allow">
    <Button onclick={onallow}>{copy.reports.fetch.once}</Button>
    <Button onclick={always}>{copy.reports.fetch.always}</Button>
    <Button onclick={onback}>{copy.reports.fetch.nevermind}</Button>
  </div>
</div>

<style>
  /* As the foot's, so the ask sits where the cards and the foot were. */
  .ask {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-2);
  }

  .words {
    display: grid;
    gap: var(--space-2);
  }

  .allow {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
