<script lang="ts">
  // What the rows that could be a transfer still wait for, and the way to the first of them.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'

  type Props = {
    /** Shown listed rows still with no answer. */
    waiting: number
    /** The line of the first of them, or null. */
    first: number | null
  }
  let { waiting, first }: Props = $props()
  function press() {
    if (first !== null) document.getElementById(`import-joined-${first}`)?.focus()
  }
</script>

<div class="wait">
  <p>{copy.imports.joins.waiting(waiting)}</p>
  <Button data-swap onclick={press}>{copy.imports.joins.first}</Button>
</div>

<style>
  .wait {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .wait p {
    margin: 0;
  }
</style>
