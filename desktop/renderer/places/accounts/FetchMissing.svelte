<script lang="ts">
  // The day rates' Fetch: the published rate of each day listed with none, asked as the rates
  // popover asks, through its consent. What came back short, or why it was refused, goes to
  // `onsaid`; with no day to ask for, it draws nothing.
  import type { DayGapWire, DayRateWire } from '../../../shared/commands'
  import { todayIn } from '../../format'
  import FetchRates from '../../ledger/FetchRates.svelte'
  import { missedWords } from '../../ledger/fetchRates'
  import { wordsFor } from '../../ledger/refusals'
  import { daysToFetch } from './currencies'

  type Props = {
    /** The day rates' rows, as report.dayRates answers them. */
    rows: readonly (DayRateWire | DayGapWire)[]
    /** The currency picked in the list. */
    code: string
    /** What a fetch said: what it missed or why it was refused, or null when every day came. */
    onsaid: (words: string | null) => void
  }
  let { rows, code, onsaid }: Props = $props()

  const days = $derived(daysToFetch(rows, code))
  let busy = $state(false)

  /** Every day listed with none, asked in one go; then what came back short goes to onsaid. */
  async function onfetch(): Promise<void> {
    if (busy) return
    busy = true
    const answer = await window.haveFish.invoke('rate.fetch', { days })
    busy = false
    if (!answer.ok) {
      onsaid(wordsFor(answer))
      return
    }
    const { missed } = answer.value
    onsaid(missed.length === 0 ? null : missedWords(missed, todayIn()))
  }
</script>

{#if days.length > 0}<div class="fetch"><FetchRates {busy} {onfetch} /></div>{/if}

<style>
  /* Fetch takes its own width; what its fold opens wraps in the pane. */
  .fetch {
    display: grid;
    justify-items: start;
  }
</style>
