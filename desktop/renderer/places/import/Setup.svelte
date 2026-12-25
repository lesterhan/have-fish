<script lang="ts">
  // The statement's setup, one step at a time: the heading, its pickers, the foot to move on, and
  // the file's rows beside them.
  import type { CsvTable } from '@have-fish/core/csv'
  import { type Snippet, tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Button from '../../parts/Button.svelte'
  import Columns from './Columns.svelte'
  import Currencies from './Currencies.svelte'
  import type { SetupStep } from './fields'
  import type { Draft } from './importing'
  import { missingTo, stepOf, stepsFor } from './setup'

  type Props = {
    accounts: readonly ListedAccount[]
    account: ListedAccount | null
    table: CsvTable
    mapping: Draft
    liability: boolean
    /** The rows' other currencies, as first met. */
    found: readonly string[]
    /** What shows beside the step, told whether a pick is still missing: the file's rows. */
    beside: Snippet<[boolean]>
    onaccount: (id: string) => void
    onmapping: (next: Draft) => void
    onrows: () => void
  }
  let {
    accounts,
    account,
    table,
    mapping,
    liability,
    found,
    beside,
    onaccount,
    onmapping,
    onrows,
  }: Props = $props()

  // A new file opens on step 1; Next, Back and a Go to set the step while it stays.
  let step = $derived.by((): SetupStep => {
    void table
    return 'basics'
  })
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let root: HTMLDivElement | undefined
  // svelte-ignore non_reactive_update (a bound element, read on every focus)
  let columns: Columns | undefined
  // svelte-ignore non_reactive_update (a bound element, read only when focusing after a Go to)
  let currencies: Currencies | undefined

  const steps = $derived(stepsFor(found))
  const shown = $derived(steps.includes(step) ? step : (steps.at(-1) ?? 'basics'))
  const columnStep = $derived(shown === 'accounts' ? null : shown)
  const at = $derived(steps.indexOf(shown) + 1)
  const of = $derived(steps.length)
  const last = $derived(at === of)
  const missing = $derived(missingTo(shown, mapping, account))
  const heading = $derived(
    copy.imports.setup.steps.title(at, of, copy.imports.setup.steps[shown]),
  )

  /** With an id, opens its step and focuses it; without, the current step's first thing to do. */
  export function focus(id?: string): void {
    if (id !== undefined) {
      const where = stepOf(id)
      step = where
      void tick().then(() => {
        if (where === 'accounts') currencies?.focus(id)
        else columns?.focus(id)
      })
      return
    }
    const pick = missing.find(
      (one) => stepOf(one.id) === shown && (one.id !== 'import-account' || accounts.length > 0),
    )
    if (pick !== undefined) {
      columns?.focus(pick.id)
      return
    }
    root?.querySelector<HTMLElement>('select, [role="switch"]')?.focus()
  }

  function go(next: SetupStep) {
    step = next
    void tick().then(() => focus())
  }

  function forward() {
    if (missing.length > 0) {
      const first = missing[0]
      if (first !== undefined) focus(first.id)
      return
    }
    if (last) {
      onrows()
      return
    }
    const next = steps[steps.indexOf(shown) + 1]
    if (next !== undefined) go(next)
  }

  function back() {
    const before = steps[steps.indexOf(shown) - 1]
    if (before !== undefined) go(before)
  }

  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return
    if (event.repeat) {
      event.preventDefault()
      return
    }
    const target = event.target
    const isPicker =
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.getAttribute('role') === 'switch')
    if (isPicker) {
      event.preventDefault()
      forward()
    }
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || root?.checkVisibility() !== true) return
    const target = event.target
    const inSetup =
      target === document.body ||
      (target instanceof Node && root?.contains(target) === true)
    if (!inSetup) return
    if (event.repeat) {
      event.preventDefault()
      return
    }
    if (at > 1) {
      event.preventDefault()
      back()
    }
  }
</script>

<svelte:document onkeydowncapture={escape} />

<!-- svelte-ignore a11y_no_static_element_interactions (controls bubble their keys up) -->
<div class="setup" bind:this={root} data-step={shown} onkeydown={keydown}>
  <h2 aria-live="polite">{heading}</h2>
  <div class="mapping">
    {#if columnStep === null}
      <Currencies
        bind:this={currencies}
        {accounts}
        currencies={found}
        {mapping}
        {onmapping}
      />
    {:else}
      <Columns
        bind:this={columns}
        {accounts}
        {account}
        {table}
        {mapping}
        {liability}
        step={columnStep}
        {onaccount}
        {onmapping}
      />
    {/if}
  </div>
  <div class="foot" class:back={at > 1}>
    <Button
      data-swap={last && missing.length === 0 ? '' : undefined}
      aria-describedby={missing.length > 0 ? 'import-setup-missing' : undefined}
      onclick={forward}
    >
      {last ? copy.imports.setup.see : copy.imports.setup.next}
    </Button>
    {#if at > 1}
      <Button key={copy.imports.setup.esc} onclick={back}>{copy.imports.setup.back}</Button>
    {/if}
    {#if missing.length > 0}
      <p id="import-setup-missing">
        {copy.imports.setup.missing(missing.map((pick) => pick.label))}
      </p>
    {/if}
  </div>
  <div class="beside">{@render beside(missing.length > 0)}</div>
</div>

<style>
  .setup {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, auto) minmax(0, 1fr) auto;
    gap: var(--space-4);
  }

  h2 {
    grid-row: 1;
    margin: 0;
    font-size: var(--text-sentence);
    font-weight: var(--weight-label);
  }

  .mapping {
    grid-row: 2;
    min-width: 0;
    min-height: 0;
    display: grid;
    align-content: start;
    gap: var(--space-4);
    overflow-y: auto;
    padding: var(--space-1);
    margin: calc(-1 * var(--space-1));
  }

  .beside {
    grid-row: 3;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    container-type: size;
  }

  @container (max-height: 7.5rem) {
    .beside > :global(*) {
      display: none;
    }
  }

  .foot {
    grid-row: 4;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: end;
    gap: var(--space-3);
  }

  .foot.back {
    grid-template-columns: auto auto minmax(0, 1fr);
  }

  .foot p {
    margin: 0;
  }

  @media (max-height: 36rem) {
    .beside {
      display: none;
    }
  }
</style>
