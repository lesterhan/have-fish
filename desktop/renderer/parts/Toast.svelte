<script lang="ts">
  // The look of a toast: words and a quiet ✕ on glass; the region it sits in owns when it goes.
  import { copy } from '../../copy'
  import Button from './Button.svelte'
  import Popover from './Popover.svelte'

  type Props = { words: string; ondismiss: () => void }
  let { words, ondismiss }: Props = $props()
</script>

<Popover glass>
  <div class="toast">
    <span class="words">{words}</span>
    <Button variant="quiet" aria-label={copy.app.toast.dismiss} onclick={ondismiss}>✕</Button>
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
