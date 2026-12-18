<script lang="ts">
  // A card's page's top row: ← All rates and Escape's hint, and Next → once fixed and another
  // card needs work.
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import Hint from '../parts/Hint.svelte'

  type Props = {
    /** The key of the next card still to fix, or null when there is none. */
    next: string | null
    /** How many times an undo emptied the page's line. */
    emptied: number
    /** Back to every card. */
    onback: () => void
    /** To the page of the next card to fix. */
    onnext: (key: string) => void
  }
  let { next, emptied, onback, onnext }: Props = $props()
</script>

<div class="nav">
  <span class="back">
    {#key emptied}
      <!-- Drawn again only as an undo takes the fix back, so the cursor on it goes to the
           field; a save leaves it drawn, so Shift+Tab or a click onto it keeps the cursor. -->
      <Button id="rates-back" variant="quiet" onclick={onback} data-back>
        {copy.reports.cards.back}
      </Button>
    {/key}
    <Hint key={copy.reports.cards.esc.key} word={copy.reports.cards.esc.back} small />
  </span>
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

  /* Back and its Esc together on the left, so Next → keeps the right. */
  .back {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
</style>
