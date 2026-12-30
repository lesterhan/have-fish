<script lang="ts">
  // The transfers the file should hold a row of and none can be, told after the rows: a count
  // with a polite voice, which a tall box keeps at its bottom, and a sentence for each.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'

  type Props = {
    /** Each transfer's words, in order. */
    said: readonly { id: string; words: string }[]
    /** Whether main lists any such transfer for this file, so the count's line keeps its room. */
    room: boolean
  }
  let { said, room }: Props = $props()
  // svelte-ignore non_reactive_update (a bound element, read only when See it is pressed)
  let list: HTMLUListElement | undefined
  function see(): void {
    list?.scrollIntoView({ block: 'nearest' })
  }
</script>

<div class="count" class:shown={said.length > 0} class:room>
  <p aria-live="polite">{said.length > 0 ? copy.imports.joins.count(said.length) : ''}</p>
  {#if said.length > 0}
    <Button onclick={see}>{copy.imports.joins.see(said.length)}</Button>
  {/if}
</div>
{#if said.length > 0}
  <ul bind:this={list}>
    {#each said as line (line.id)}
      <li>{line.words}</li>
    {/each}
  </ul>
{/if}

<style>
  .count {
    position: sticky;
    left: 0;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    background: var(--color-background);
  }
  .count.shown {
    padding: var(--space-1) var(--space-3);
    border-block-start: var(--border-width) solid var(--color-rule);
  }
  .count p {
    margin: 0;
    font-size: var(--text-small);
  }
  ul {
    position: sticky;
    left: 0;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    list-style: none;
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-small);
    border-block-start: var(--border-width) solid var(--color-rule);
  }
  @container rows (min-height: 15.1rem) {
    /* The header, the tallest row (a question after No, with its words, 360 wide), the count's
       line and the box's sideways scrollbar, measured: 25.3 + 160.2 + 38.6 + 14.6px (PR 854). */
    .count {
      bottom: 0;
    }
    .count.room {
      min-block-size: calc(1lh + 2 * var(--space-1) + 2 * var(--border-width));
      padding: var(--space-1) var(--space-3);
      border-block-start: var(--border-width) solid transparent;
    }
    .count.room.shown {
      border-block-start-color: var(--color-rule);
    }
  }
</style>
