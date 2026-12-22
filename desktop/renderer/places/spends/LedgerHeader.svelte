<script lang="ts">
  // The Ledger's top: its header with + New, and the notice over the list.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'

  type Props = {
    /** Why an undo or redo refused here, until I put it away. */
    refusal: string | null
    /** Why the lists couldn't load, until they next do. */
    unloaded: string | null
    /** The line that writes a spend is open: + New is plain. */
    composing: boolean
    /** Ctrl+N or + New: today's page comes in first, then the line opens above it. */
    onnew: () => void
    /** Put the refusal away. */
    onclear: () => void
  }
  let { refusal, unloaded, composing, onnew, onclear }: Props = $props()

  /** The load failure I put away; a different one shows again. */
  let dismissed = $state<string | null>(null)
  const notice = $derived(refusal ?? (unloaded !== dismissed ? unloaded : null))

  function dismiss() {
    if (refusal !== null) onclear()
    else dismissed = unloaded
  }
</script>

<div class="top">
  <Header title={copy.app.places.ledger}>
    <Button action="newSpend" variant={composing ? 'plain' : 'primary'} onclick={onnew}>
      {copy.spends.composer.new}
    </Button>
  </Header>
  {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
</div>

<style>
  .top {
    grid-area: top;
    display: grid;
    gap: var(--space-3);
    padding-inline: var(--space-4);
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    .top {
      padding-inline: var(--space-3);
    }
  }
</style>
