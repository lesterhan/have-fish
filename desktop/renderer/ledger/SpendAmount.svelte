<script lang="ts">
  // A spend's amount in a list: as paid, or in the home currency, marked as sure as its rate is.
  import type { ListedTransaction } from '../../shared/commands'
  import Money from '../parts/Money.svelte'
  import { type Reading, cellOf, lookOf } from './amounts'
  import { wayOf } from './row'

  type Props = {
    /** The spend whose amount this is. */
    t: ListedTransaction
    /** How the list reads, where it can flip; none, it reads what the spend was paid in. */
    reading?: Reading | undefined
  }
  let { t, reading }: Props = $props()

  const cell = $derived(cellOf(t, reading))
  const look = $derived(lookOf(cell.mark))
</script>

<span data-look={look} class:guessed={look === 'guessed'} class:converted={look === 'converted'}
  ><Money of={cell.of} way={wayOf(t.shape)} column /></span
>

<style>
  .guessed {
    text-decoration: underline wavy var(--color-error);
  }

  .converted {
    text-decoration: underline dotted var(--color-muted);
  }
</style>
