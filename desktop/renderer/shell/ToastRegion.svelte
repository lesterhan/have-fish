<script lang="ts">
  // The window's one toast region: at its foot, heard, gone after a while or held.
  import { onMount } from 'svelte'
  import { copy } from '../../copy'
  import { onToast, TOAST_MS } from '../parts/toast'
  import Toast from '../parts/Toast.svelte'

  let words = $state<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let box = $state<HTMLDivElement | undefined>()
  let before: HTMLElement | null = null
  let pointer = false
  let cursor = false

  function clear() {
    clearTimeout(timer)
    timer = undefined
  }

  function resume() {
    clear()
    if (words !== null && !pointer && !cursor) timer = setTimeout(hide, TOAST_MS)
  }

  function hide() {
    clear()
    const active = document.activeElement
    const inside = box !== undefined && active instanceof Node && box.contains(active)
    words = null
    pointer = false
    cursor = false
    if (inside && before !== null && before.isConnected) before.focus()
    before = null
  }

  function focusIn(event: FocusEvent) {
    const where = event.currentTarget as HTMLElement
    const related = event.relatedTarget
    if (!(related instanceof Node && where.contains(related))) {
      before = related instanceof HTMLElement ? related : null
    }
    cursor = true
    clear()
  }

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
      words = next
      resume()
    })
    return () => {
      stop()
      clear()
    }
  })
</script>

<div class="region" role="status" aria-label={copy.app.toast.label}>
  {#if words !== null}
    <!-- svelte-ignore a11y_no_static_element_interactions (holds the toast) -->
    <div
      class="box"
      bind:this={box}
      onpointerenter={pointerIn}
      onpointerleave={pointerOut}
      onfocusin={focusIn}
      onfocusout={focusOut}
    >
      <Toast {words} ondismiss={hide} />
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
