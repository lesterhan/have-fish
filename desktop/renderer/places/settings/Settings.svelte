<script lang="ts">
  // This computer's own settings, the ledger's home currency, and which version this is.
  import { CURRENCIES } from '@have-fish/core/currencies'
  import { copy } from '../../../copy'
  import { version } from '../../../package.json'
  import { homeCurrency } from '../../home.svelte'
  import { wordsFor } from '../../ledger/refusals'
  import Field from '../../parts/Field.svelte'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'

  type Props = { hidden: boolean }
  let { hidden }: Props = $props()

  /** What main kept: off until it is turned on, and anything it can't read is off. */
  let lookUp = $state(false)
  /** Why a set was refused, until I put it away. */
  let error = $state<string | null>(null)
  let box: HTMLInputElement | undefined
  let picker: HTMLSelectElement | undefined

  // Asked each time it shows, so the switch is this computer's, as main keeps it.
  $effect(() => {
    if (hidden) return
    void ask()
  })

  /** Whether main keeps this computer looking rates up. */
  async function ask(): Promise<void> {
    const asked = await window.haveFish.invoke('settings.rates.get', {})
    if (asked.ok) lookUp = asked.value.on
  }

  /** Sets it, then shows what main kept; a refusal says why and puts the box back. */
  async function change(event: Event & { currentTarget: HTMLInputElement }) {
    const asked = await window.haveFish.invoke('settings.rates.set', {
      on: event.currentTarget.checked,
    })
    if (!asked.ok) {
      error = wordsFor(asked)
      if (box !== undefined) box.checked = lookUp
      return
    }
    error = null
    lookUp = asked.value.on
  }

  function dismiss() {
    error = null
  }

  /** Sends the pick, None as null; a refusal says why in the notice, and puts the select back. */
  async function choose(event: Event & { currentTarget: HTMLSelectElement }) {
    const picked = event.currentTarget.value
    const asked = await window.haveFish.invoke('home.choose', {
      currency: picked === '' ? null : picked,
    })
    if (!asked.ok) {
      error = wordsFor(asked)
      if (picker !== undefined) picker.value = homeCurrency.code ?? ''
      return
    }
    error = null
  }

  /** Coming here from another place: the home currency. */
  export function focus() {
    picker?.focus()
  }

  /** Nothing here to select: an undo never shows Settings. */
  export function show(_id: string): Promise<void> {
    return Promise.resolve()
  }

  /** An undo or redo refused while this place is showing. */
  export function refused(words: string) {
    error = words
  }
</script>

<main class="settings" {hidden}>
  <div class="top">
    <Header title={copy.settings.title} line={copy.settings.line} />
    {#if error}<Notice words={error} ondismiss={dismiss} />{/if}
  </div>
  <Field id="settings-home" label={copy.settings.home}>
    {#snippet note()}{homeCurrency.code === null
        ? copy.settings.noneNote
        : copy.settings.homeNote}{/snippet}
    {#snippet children(describedby)}
      <select
        id="settings-home"
        name="home"
        value={homeCurrency.code ?? ''}
        onchange={choose}
        aria-describedby={describedby}
        bind:this={picker}
      >
        <option value="">{copy.settings.none}</option>
        {#each CURRENCIES as code (code)}
          <option value={code}>{code}</option>
        {/each}
      </select>
    {/snippet}
  </Field>
  <Field id="settings-rates" label={copy.settings.rates}>
    {#snippet note()}{copy.reports.fetch.sends}{/snippet}
    {#snippet children(describedby)}
      <input
        id="settings-rates"
        type="checkbox"
        role="switch"
        aria-describedby={describedby}
        checked={lookUp}
        onchange={change}
        bind:this={box}
      />
    {/snippet}
  </Field>
  <p class="version">{copy.settings.version(version)}</p>
</main>

<style>
  main {
    min-height: 0;
    display: grid;
    align-content: start;
    gap: var(--space-4);
    padding: var(--space-4);
  }

  main[hidden] {
    display: none;
  }

  .top {
    display: grid;
    gap: var(--space-3);
  }

  .version {
    margin: 0;
    color: var(--color-muted);
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    main {
      padding: var(--space-3);
    }
  }
</style>
