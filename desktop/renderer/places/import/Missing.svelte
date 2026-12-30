<script lang="ts">
  // The transfers the file should hold a row of and none can be, told above the rows, with a
  // polite voice so a screen reader hears one as it comes.
  type Props = {
    /** Each transfer's words, in order. */
    said: readonly { id: string; words: string }[]
  }
  let { said }: Props = $props()
</script>

<div aria-live="polite">
  {#if said.length > 0}
    <ul>
      {#each said as line (line.id)}
        <li>{line.words}</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  ul {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    list-style: none;
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-small);
    border-block-end: var(--border-width) solid var(--color-rule);
  }
</style>
