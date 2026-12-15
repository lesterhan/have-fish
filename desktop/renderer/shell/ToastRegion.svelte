<script lang="ts">
  // The window's one toast region: at its foot, heard by a screen reader, gone after a while or held.
  import { onMount } from 'svelte'
  import { copy } from '../../copy'
  import { onToast, TOAST_MS } from '../parts/toast'
  import Toast from '../parts/Toast.svelte'

  let words = $state<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  function clear() {
    clearTimeout(timer)
    timer = undefined
  }

  function hide() {
    clear()
    words = null
  }

  function start() {
    clear()
    timer = setTimeout(hide, TOAST_MS)
  }

  onMount(() => {
    const stop = onToast((next) => {
      words = next
      start()
    })
    return () => {
      stop()
      clear()
    }
  })
</script>

<div class="region" role="status" aria-label={copy.app.toast.label}>
  {#if words !== null}
    <!-- svelte-ignore a11y_no_static_element_interactions (the box holds the toast it listens on) -->
    <div
      class="toast"
      onpointerenter={clear}
      onpointerleave={start}
      onfocusin={clear}
      onfocusout={start}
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

  .toast {
    pointer-events: auto;
  }
</style>
