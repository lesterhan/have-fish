<script lang="ts">
  // A toast's look: words and ✕, or an ask's two answers, on glass; its region owns when it goes.
  import { copy } from '../../copy'
  import Button from './Button.svelte'
  import Popover from './Popover.svelte'
  import type { Answers } from './toast'

  type Props = { words: string; ondismiss: () => void; answers?: Answers }
  let { words, ondismiss, answers }: Props = $props()

  /** Yes: the ask's own answer, then put away, as Not now is. */
  function yes() {
    answers?.onyes()
    ondismiss()
  }
</script>

<Popover glass>
  <div class="toast">
    <span class="words">{words}</span>
    {#if answers}
      <Button onclick={yes}>{answers.yes}</Button>
      <Button onclick={ondismiss}>{answers.no}</Button>
    {:else}
      <Button variant="quiet" aria-label={copy.app.toast.dismiss} onclick={ondismiss}>✕</Button>
    {/if}
  </div>
</Popover>

<style>
  .toast {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-quiet);
    color: var(--color-text);
  }

  .words {
    flex: 1;
  }
</style>
