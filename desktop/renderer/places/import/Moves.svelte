<script lang="ts">
  // What the moves within one currency still wait for, and the way to the first of them.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'

  type Props = {
    /** Shown moves within one currency still with no account. */
    waiting: number
    /** The line of the first of them, or null. */
    first: number | null
    /** Whether Target amount is unread. */
    unread: boolean
    onsetup: (id: string) => void
  }
  let { waiting, first, unread, onsetup }: Props = $props()
</script>

{#if unread}
  <div class="wait">
    <p>{copy.imports.moves.unread(waiting)}</p>
    <Button data-swap onclick={() => onsetup('import-paid')}>
      {copy.imports.rows.goTo(copy.imports.columns.paid)}
    </Button>
  </div>
{:else}
  <div class="wait">
    <p>{copy.imports.moves.waiting(waiting)}</p>
    <Button
      data-swap
      onclick={() => {
        if (first !== null) document.getElementById(`import-moved-${first}`)?.focus()
      }}
    >
      {copy.imports.moves.first}
    </Button>
  </div>
{/if}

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
