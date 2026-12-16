<script lang="ts">
  // The window's one toast region: at its foot, heard; words go unless held, and an ask waits.
  import { onMount } from 'svelte'
  import { copy } from '../../copy'
  import { type Ask, onToast, TOAST_MS } from '../parts/toast'
  import Toast from '../parts/Toast.svelte'

  /** Words, which go after TOAST_MS unless held, or an ask, which waits; null for none. */
  let shown = $state<string | Ask | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when hiding or taking focus)
  let box: HTMLDivElement | undefined
  let before: HTMLElement | null = null
  let pointer = false
  let cursor = false

  function clear() {
    clearTimeout(timer)
    timer = undefined
  }

  function resume() {
    clear()
    if (typeof shown === 'string' && !pointer && !cursor) timer = setTimeout(hide, TOAST_MS)
  }

  function hide() {
    clear()
    const inside = box?.contains(document.activeElement) ?? false
    shown = null
    pointer = false
    cursor = false
    if (inside && before !== null && before.isConnected) before.focus()
    before = null
  }

  function focusIn(event: FocusEvent) {
    const related = event.relatedTarget
    if (related instanceof HTMLElement && box !== undefined && !box.contains(related)) {
      before = related
    }
    cursor = true
    clear()
  }

  // The window leaving ends the hold too, unlike a popover: a toast is a passing word (see #772).
  function focusOut() {
    cursor = false
    resume()
  }

  function pointerIn() {
    pointer = true
    clear()
  }

  function pointerOut() {
    pointer = false
    resume()
  }

  onMount(() => {
    const stop = onToast((next) => {
      shown = next
      resume()
    })
    return () => {
      stop()
      clear()
    }
  })
</script>

<div class="region" role="status" aria-label={copy.app.toast.label}>
  {#if shown !== null}
    <!-- svelte-ignore a11y_no_static_element_interactions (holds the toast) -->
    <div
      class="box"
      bind:this={box}
      onpointerenter={pointerIn}
      onpointerleave={pointerOut}
      onfocusin={focusIn}
      onfocusout={focusOut}
    >
      {#if typeof shown === 'string'}
        <Toast words={shown} ondismiss={hide} />
      {:else}
        <Toast words={shown.words} answers={shown} ondismiss={hide} />
      {/if}
    </div>
  {/if}
</div>

<style>
  .region {
    position: fixed;
    inset-inline: 0;
    inset-block-end: var(--space-4);
    display: flex;
    justify-content: center;
    z-index: 20;
    pointer-events: none;
  }

  .box {
    pointer-events: auto;
  }
</style>
