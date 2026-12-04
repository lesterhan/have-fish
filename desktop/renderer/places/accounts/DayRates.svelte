<script lang="ts">
  // The rates the ledger holds for the picked currency, newest day first, each read as one of
  // home in it and said typed or fetched. Enter or a second click on one opens a field under it,
  // which writes what's typed as my rate for that day on Enter, and closes on Esc. Delete on one
  // removes its rate, with nothing to confirm: Ctrl+Z puts it back.
  import { copy } from '../../../copy'
  import type { DayRateWire } from '../../../shared/commands'
  import { homeCurrency } from '../../home.svelte'
  import { query } from '../../ledger/query'
  import { wordsFor } from '../../ledger/refusals'
  import { kept } from '../../ledger/selection'
  import Day from '../../parts/Day.svelte'
  import Empty from '../../parts/Empty.svelte'
  import Field from '../../parts/Field.svelte'
  import Headings from '../../parts/Headings.svelte'
  import Listbox from '../../parts/Listbox.svelte'
  import Notice from '../../parts/Notice.svelte'
  import { windowKeyOf } from '../../shortcuts'
  import { dayRatesNotice, dayRateWords, loadDayRates, removeDayRate } from './currencies'

  type Props = {
    /** The currency picked in the list. */
    code: string
    /** Its tab is chosen, and Accounts showing. */
    shown: boolean
    /** The last rate was removed, and the list with it: the cursor goes where the pane says. */
    onemptied: () => void
  }
  let { code, shown, onemptied }: Props = $props()

  const words = copy.accounts.currencies.rates
  const rates = query(window.haveFish, ['report.dayRates'], loadDayRates)
  $effect(() => rates.set(code))
  $effect(() => rates.start())
  $effect(() => rates.show(shown))

  /** The day rates, once report.dayRates answers; none until then. */
  const answered = $derived($rates.value?.rates ?? [])
  /** Why the rates couldn't load, until I put it away; a different failure shows again. */
  const unloaded = $derived($rates.failure && wordsFor($rates.failure))
  let dismissed = $state<string | null>(null)

  /** The row the keys are on, by its rate's id: the first, until they move it. */
  let chosen = $state<string | null>(null)
  const active = $derived(kept(answered, chosen))

  /** The row whose field is open, by its rate's id; none until Enter or a second click. */
  let opened = $state<string | null>(null)
  /** Why the last change or removal was refused: under its field, else in the notice. */
  let refused = $state<string | null>(null)
  let list = $state<ReturnType<typeof Listbox<DayRateWire>>>()
  /** What was typed in a row's field, by its rate's id: kept when another row is reached. */
  const drafts = new Map<string, string>()
  // svelte-ignore non_reactive_update (a bound element, refocused when its row opens again)
  let field: HTMLInputElement | undefined
  let saving = false
  let removing = false

  const notice = $derived(dayRatesNotice(unloaded, dismissed, refused, opened !== null))

  function dismiss() {
    if (unloaded !== null && unloaded !== dismissed) dismissed = unloaded
    else refused = null
  }

  /** The field under `id`'s row, holding its rate, or what was typed there before. */
  function edit(id: string) {
    chosen = id
    opened = id
    refused = null
    field?.focus()
    field?.select()
  }

  /** The keys or a click on `id`: a field open under another row closes, keeping its typing. */
  function reach(id: string) {
    if (opened !== null && opened !== id) {
      opened = null
      refused = null
    }
    chosen = id
  }

  /** The field closed, and the cursor back on the list. */
  function close() {
    opened = null
    refused = null
    list?.focus()
  }

  /** Enter on the active row opens its field; Delete removes its rate. */
  function onkey(event: KeyboardEvent): boolean {
    const pressedDelete = windowKeyOf(event) === 'remove'
    if ((event.key !== 'Enter' && !pressedDelete) || active === null) return false
    event.preventDefault()
    if (pressedDelete) void takeOut(active)
    else edit(active)
    return true
  }

  /** `id`'s rate taken out: the row below it active, else the one above, and its typing gone. */
  async function takeOut(id: string) {
    if (removing) return
    removing = true
    const answer = await removeDayRate(window.haveFish, answered, id)
    removing = false
    refused = answer.ok ? null : answer.words
    if (!answer.ok) return
    drafts.delete(id)
    if (opened === id) opened = null
    chosen = answer.next
    if (answer.next === null) onemptied()
  }

  /** Enter writes what's typed as my rate for the row's day, one of home in it; Esc closes. */
  async function onfield(
    event: KeyboardEvent & { currentTarget: HTMLInputElement },
    entry: DayRateWire,
  ) {
    if (event.key === 'Escape') {
      event.preventDefault()
      drafts.delete(entry.id)
      close()
      return
    }
    if (event.key !== 'Enter' || saving) return
    event.preventDefault()
    // The shown rate is rounded and turned round, so writing it unchanged would change it.
    if (event.currentTarget.value === entry.rate) {
      drafts.delete(entry.id)
      close()
      return
    }
    saving = true
    const answer = await window.haveFish.invoke('rate.write', {
      date: entry.date,
      currency: code,
      rate: event.currentTarget.value,
      fromHome: true,
    })
    saving = false
    if (!answer.ok) {
      refused = wordsFor(answer)
      return
    }
    drafts.delete(entry.id)
    chosen = answer.value.id
    close()
  }
</script>

<div class="rates">
  <Headings columns="minmax(0, 1fr)" names={[{ name: words.label }]} />
  {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
  {#if $rates.value !== null && answered.length === 0}
    <Empty>{words.none}</Empty>
  {:else}
    <Listbox
      bind:this={list}
      items={answered}
      idOf={(entry) => entry.id}
      {active}
      label={words.label}
      idPrefix="day-rate"
      columns="minmax(0, 1fr)"
      {onkey}
      onactive={reach}
      onpick={(id) => (id === chosen ? edit(id) : reach(id))}
      {opened}
    >
      {#snippet row(entry)}
        <span
          ><Day date={entry.date} />{' · '}{dayRateWords(entry, homeCurrency.code, code)}</span
        >
      {/snippet}
      {#snippet details(entry)}
        <Field id="day-rate" label={words.field} error={refused}>
          {#snippet children(describedby)}
            <span class="rate">
              <span>{words.one(homeCurrency.code)}</span>
              <input
                bind:this={field}
                id="day-rate"
                name="rate"
                value={drafts.get(entry.id) ?? entry.rate}
                inputmode="decimal"
                autocomplete="off"
                maxlength="64"
                aria-invalid={refused !== null}
                aria-describedby={describedby}
                oninput={(event) => drafts.set(entry.id, event.currentTarget.value)}
                onkeydown={(event) => onfield(event, entry)}
                {@attach (input) => {
                  input.focus()
                  input.select()
                }}
              />
              <span>{code}</span>
            </span>
          {/snippet}
        </Field>
      {/snippet}
    </Listbox>
  {/if}
</div>

<style>
  .rates {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .rates > :global(:last-child) {
    flex: 1 1 0;
  }

  .rate {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .rate > input {
    flex: 1;
  }
</style>
