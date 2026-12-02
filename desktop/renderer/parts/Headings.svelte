<script lang="ts">
  // The headings over a list's columns, laid out as its rows are. Each row's cells say what they
  // are to a screen reader, so a heading is for the eye, unless it's a button: one that flips how
  // a column reads. One over figures aligns to its end. Dimmed with their list, when it steps back.
  type Heading = { name: string; end?: boolean; onclick?: (() => void) | undefined }
  type Props = { columns: string; names: readonly Heading[]; dimmed?: boolean }
  let { columns, names, dimmed = false }: Props = $props()
</script>

<div
  class="headings"
  data-headings
  data-dimmed={dimmed || undefined}
  style:grid-template-columns={columns}
>
  {#each names as { name, end, onclick }, i (i)}
    {#if onclick === undefined}
      <span class:end aria-hidden="true">{name}</span>
    {:else}
      <button type="button" class:end {onclick}>{name}</button>
    {/if}
  {/each}
</div>

<style>
  .headings {
    display: grid;
    column-gap: var(--space-3);
    align-items: end;
    padding: var(--space-2);
    border-block-end: var(--border-width) solid var(--color-rule);
    /* The list's scrollbar takes its width at the end; the headings keep the same. */
    overflow: hidden;
    scrollbar-gutter: stable;
  }

  /* On the cells, so a column in `em` is as wide as the rows' below. */
  span,
  button {
    font-size: var(--text-small);
    font-weight: var(--weight-label);
    color: var(--color-muted);
  }

  /* A heading that flips its column reads as the plain ones, and takes the app's focus ring. */
  button {
    padding: 0;
    border: 0;
    background: none;
    font-family: inherit;
    line-height: inherit;
  }

  /* As the list's rows step back (Listbox). */
  .headings[data-dimmed] > span,
  .headings[data-dimmed] > button {
    filter: var(--step-back);
  }

  .end {
    justify-self: end;
  }
</style>
