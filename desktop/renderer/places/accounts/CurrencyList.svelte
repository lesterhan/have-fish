<script lang="ts">
  // The currencies I hold, as one list to pick from, and the pane of the one picked beside it:
  // each row its code, what it borrowed and what that cost, with the pick's arrivals in the pane.
  import { onMount, untrack } from 'svelte'
  import { copy } from '../../../copy'
  import { homeCurrency } from '../../home.svelte'
  import { kept } from '../../ledger/selection'
  import { NARROW } from '../../narrow'
  import Listbox from '../../parts/Listbox.svelte'
  import CurrencyPane from './CurrencyPane.svelte'
  import Guessed from './Guessed.svelte'
  import { type CurrencyLine, costWords, heldWords } from './currencies'

  type Props = {
    /** Each currency's line, in the order the list shows them. */
    lines: CurrencyLine[]
    /** Its tab is chosen, and Accounts showing. */
    shown: boolean
    /** Shows a transaction in the Ledger, selected, with the cursor there. */
    showInLedger: (id: string) => void
  }
  let { lines, shown, showInLedger }: Props = $props()

  /** The currency picked, by its code, and in a narrow window whether the pane is over the list. */
  let picked = $state<string | null>(null)
  let open = $state(false)
  let list = $state<ReturnType<typeof Listbox<CurrencyLine>>>()

  const line = $derived(lines.find((one) => one.currency === picked))

  // Each load of the lines: the pick stays where it can, and the first currency until one is.
  $effect(() => {
    const now = lines
    untrack(() => {
      picked = kept(
        now.map((one) => ({ id: one.currency })),
        picked,
      )
    })
  })

  onMount(() => {
    const narrow = matchMedia(NARROW)
    const widened = () => {
      if (!narrow.matches) open = false
    }
    narrow.addEventListener('change', widened)
    return () => narrow.removeEventListener('change', widened)
  })

  function onkey(event: KeyboardEvent): boolean {
    if (event.key !== 'Enter') return false
    event.preventDefault()
    open = matchMedia(NARROW).matches
    return true
  }

  function closePane() {
    open = false
    list?.focus()
  }
</script>

<div class="list">
  <Listbox
    bind:this={list}
    items={lines}
    idOf={(one) => one.currency}
    active={picked}
    label={copy.accounts.currencies.label}
    idPrefix="currency"
    columns="minmax(0, 1fr)"
    {onkey}
    onactive={(code) => (picked = code)}
    onpick={(code) => {
      picked = code
      open = matchMedia(NARROW).matches
    }}
  >
    {#snippet row(one)}<span
        >{heldWords(one)}{#if homeCurrency.code !== null}{' · '}<Guessed
            when={one.borrowed === true}>{costWords(one, homeCurrency.code)}</Guessed
          >{/if}</span
      >{/snippet}
  </Listbox>
</div>
<div class="pane">
  {#if line}
    {#key picked}
      <CurrencyPane {line} {shown} {open} onback={closePane} {showInLedger} />
    {/key}
  {/if}
</div>

<style>
  .list {
    grid-area: list;
    display: grid;
    min-height: 0;
  }

  .pane {
    grid-area: pane;
    display: grid;
    min-height: 0;
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    /* The pane slides over the list, out of the grid. */
    .pane {
      display: contents;
    }
  }
</style>