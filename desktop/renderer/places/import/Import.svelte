<script lang="ts">
  // The Import place: a bank statement dropped, its columns mapped, its rows shown, and a
  // confirm that writes them.
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import Statement from './Statement.svelte'

  type Props = {
    hidden: boolean
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
  }
  let { hidden, ledger }: Props = $props()

  let error = $state<string | null>(null)
  let statement: Statement | undefined

  function dismiss() {
    error = null
  }

  /** Coming here from another place, or from Ctrl+I: the cursor on the drop target. */
  export function focus() {
    statement?.focus()
  }

  /** Nothing here to select: an undo never shows Import. */
  export function show(_id: string): Promise<void> {
    return Promise.resolve()
  }

  /** An undo or redo refused while this place is showing. */
  export function refused(words: string) {
    error = words
  }
</script>

<main class="import" {hidden}>
  <section class="place" aria-label={copy.imports.title}>
    <div class="top">
      <Header title={copy.imports.title} />
      {#if error}<Notice words={error} ondismiss={dismiss} />{/if}
    </div>
    <Statement bind:this={statement} {ledger} onrefused={refused} />
  </section>
</main>

<style>
  main {
    min-height: 0;
    display: grid;
    padding: var(--space-4);
  }

  main[hidden] {
    display: none;
  }

  .place {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    align-content: start;
    gap: var(--space-4);
  }

  .top {
    display: grid;
    gap: var(--space-3);
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    main {
      padding: var(--space-3);
    }
  }
</style>
