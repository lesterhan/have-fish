<script lang="ts">
  // A transaction shown where I am, read only: its sentence on glass under the row that stands
  // for it, and a button on to the Ledger. Escape or a click away shuts it.
  import { onMount } from 'svelte'
  import { copy } from '../../copy'
  import Button from '../parts/Button.svelte'
  import { dismiss } from '../parts/dismiss'
  import { floating } from '../parts/floating'
  import Popover from '../parts/Popover.svelte'
  import { query } from './query'
  import SpendSentence from './SpendSentence.svelte'

  type Props = {
    /** The transaction shown. */
    id: string
    /** The row clicked, which it hangs from. */
    anchor: HTMLElement
    /** Closed by Escape or a click away; `back` when the cursor goes back to the row's list. */
    onclose: (back: boolean) => void
    /** Show in the Ledger: the transaction there, selected. */
    onledger: (id: string) => void
  }
  let { id, anchor, onclose, onledger }: Props = $props()

  const words = copy.spends.peek
  const shown = query(window.haveFish, ['transaction.get'], (ask, id: string) =>
    ask('transaction.get', { ids: [id] }),
  )
  $effect(() => shown.set(id))
  $effect(() => shown.start())
  $effect(() => shown.show(true))
  const transaction = $derived($shown.value?.[0] ?? null)
  let ledger: Button | undefined
  onMount(() => ledger?.focus())
</script>

<div
  class="layer"
  role="dialog"
  aria-label={words.label}
  tabindex="-1"
  use:floating={anchor}
  use:dismiss={{ waiting: () => false, onclose }}
>
  <Popover glass>
    <div class="body">
      {#if transaction}<SpendSentence {transaction} idPrefix="peek" />{/if}
    </div>
    <div class="foot">
      <Button bind:this={ledger} onclick={() => onledger(id)}>{words.ledger}</Button>
    </div>
  </Popover>
</div>

<style>
  /* Hangs under its row, over the rows below; floating.ts places it. */
  .layer {
    position: absolute;
    inset-inline-start: 0;
    top: calc(100% + var(--space-1));
    z-index: 2;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    inline-size: min(24rem, 90vw);
    max-height: var(--room, none);
  }

  .body,
  .foot {
    padding: var(--space-3);
  }

  .foot {
    display: flex;
    justify-content: end;
  }
</style>
