<script lang="ts">
  // The Ledger's top: its header, the notice, and the form that checks a balance. A check written
  // moves the list to its day.
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import { rowOfDay } from '../../ledger/row'
  import Button from '../../parts/Button.svelte'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import CheckForm from './CheckForm.svelte'
  import type { Opener } from './checkForm'

  type Props = {
    /** Why an undo or redo refused here, until I put it away. */
    refusal: string | null
    /** Why the lists couldn't load, until they next do. */
    unloaded: string | null
    /** The line that writes a spend is open: + New is plain. */
    composing: boolean
    /** The store's ledger: its accounts to check, and its days and rows to select. */
    ledger: LedgerStore
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
    /** A row to select: the one whose band carries the check just written. */
    onshow: (id: string) => void
    /** Ctrl+N or + New: today's page comes in first, then the line opens above it. */
    onnew: () => void
    /** Put the refusal away. */
    onclear: () => void
    /** Back to the place, when the form opened from the action. */
    onback: () => void
  }
  let {
    refusal,
    unloaded,
    composing,
    ledger,
    forgetTyping,
    onshow,
    onnew,
    onclear,
    onback,
  }: Props = $props()

  /** The load failure I put away; a different one shows again. */
  let dismissed = $state<string | null>(null)
  const notice = $derived(refusal ?? (unloaded !== dismissed ? unloaded : null))
  let button: Button | undefined
  let form: CheckForm | undefined

  function dismiss() {
    if (refusal !== null) onclear()
    else dismissed = unloaded
  }

  /** Ctrl+K or the File menu: opens the balance check form as the action does. */
  export function checkBalance() {
    form?.open('action')
  }

  function openedByButton() {
    form?.open('button')
  }

  /** Closed from inside: back to the button if it opened it, else to the place. */
  function closed(from: Opener) {
    if (from === 'button') button?.focus()
    else onback()
  }

  /** A check was written on `date`: once the ledger catches up, select its day's row. */
  async function showDay(date: string) {
    await ledger.caughtUp()
    const row = await ledger.rowAt(rowOfDay(ledger.current().days, date))
    if (row !== undefined) onshow(row.id)
  }
</script>

<div class="top">
  <Header title={copy.app.places.ledger}>
    <span class="acts">
      <Button action="newSpend" variant={composing ? 'plain' : 'primary'} onclick={onnew}>
        {copy.spends.composer.new}
      </Button>
      <Button bind:this={button} onclick={openedByButton}>
        {copy.actions.labels.checkBalance}
      </Button>
    </span>
  </Header>
  {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
  <CheckForm
    bind:this={form}
    accounts={$ledger.accounts}
    {forgetTyping}
    onchecked={showDay}
    onclose={closed}
  />
</div>

<style>
  .top {
    grid-area: top;
    display: grid;
    gap: var(--space-3);
    padding-inline: var(--space-4);
  }

  .acts {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    .top {
      padding-inline: var(--space-3);
    }
  }
</style>
