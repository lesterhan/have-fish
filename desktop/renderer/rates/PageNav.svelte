<script lang="ts">
  // A card's page's top row: ← All rates, and Next → once fixed and another card needs work.
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'

  type Props = {
    /** The key of the next card still to fix, or null when there is none. */
    next: string | null
    /** Whether the page's own line is saved. */
    fixed: boolean
    /** Back to every card. */
    onback: () => void
    /** To the page of the next card to fix. */
    onnext: (key: string) => void
  }
  let { next, fixed, onback, onnext }: Props = $props()
</script>

<div class="nav">
  {#key fixed}
    <!-- Drawn again as the fix comes or goes, so an undo with it focused drops the cursor. -->
    <Button id="rates-back" variant="quiet" onclick={onback} data-back>
      {copy.reports.cards.back}
    </Button>
  {/key}
  {#if next !== null}
    <Button variant="quiet" onclick={() => onnext(next)} data-next>
      {copy.reports.cards.next}
    </Button>
  {/if}
</div>

<style>
  /* The quiet button's own padding puts its words on the box's edge below. */
  .nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: var(--space-2) 0 0;
  }
</style>
