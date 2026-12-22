<script lang="ts">
  // The Import place: the statement being read, and the imports written, newest first.
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import ImportList from './ImportList.svelte'
  import Statement from './Statement.svelte'

  type Props = {
    hidden: boolean
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
  }
  let { hidden, ledger }: Props = $props()

  let error = $state<string | null>(null)
  /** The load failure I put away; a different one shows again. */
  let dismissed = $state<string | null>(null)
  let statement: Statement | undefined

  const listed = query(window.haveFish, ['import.list'], (ask) => ask('import.list', {}))
  listed.set({})
  $effect(() => listed.start())
  $effect(() => listed.show(!hidden))

  /** Why the list couldn't load, until it next does. */
  const unloaded = $derived($listed.failure ? wordsFor($listed.failure) : null)
  /** A refusal stays until I put it away, as does a load failure. */
  const notice = $derived(error ?? (unloaded !== dismissed ? unloaded : null))

  function dismiss() {
    if (error !== null) error = null
    else dismissed = unloaded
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
      {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
    </div>
    <Statement bind:this={statement} {ledger} onrefused={refused}>
      {#snippet idle()}
        <ImportList imports={$listed.value ?? []} />
      {/snippet}
    </Statement>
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
