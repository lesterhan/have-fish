<script lang="ts">
  // The line that writes a spend, in the ledger: From, Date, Amount, Description, To, in the order
  // you think of them, with Charged after the amount when From can't hold the amount's currency.
  // Every part shows its word until filled, the next one carries its Tab key, and a part it can't
  // read is underlined red, with why beside it. Enter writes it, the line stays open for the
  // next one, and Esc or Done closes it. While it's open, the ledger steps back.
  import { type Snippet, tick, untrack } from 'svelte'
  import { copy } from '../../copy'
  import type { ListedAccount, ListedPath } from '../../shared/commands'
  import {
    after,
    arrivedIn,
    before,
    chargedIn,
    type DayChoice,
    dateSuggestions,
    type Part,
    partsShown,
    startPart,
    tabMark,
    writtenIn,
  } from './composer'
  import { dayOf, todayIn } from '../format'
  import { homeCurrency } from '../home.svelte'
  import Button from '../parts/Button.svelte'
  import Day from '../parts/Day.svelte'
  import { floating } from '../parts/floating'
  import Keys from '../parts/Keys.svelte'
  import Listbox from '../parts/Listbox.svelte'
  import PathPicker from './PathPicker.svelte'
  import Popover from '../parts/Popover.svelte'
  import { fromOf, toOf } from './picker'
  import type { Field as Where } from './refusals'
  import type { SpendActions } from './spendActions'

  type Props = {
    /** What a spend can do: the place's. */
    actions: SpendActions
    /** Open: the line shows, and the ledger under it steps back. */
    open: boolean
    /** With no accounts and no spends: the parts show examples in the format to type. */
    firstRun: boolean
    accounts: readonly ListedAccount[]
    /** The account From holds while it's left alone. */
    assumedName: string | undefined
    /** Every path, with its last use; the ledger reads it once per change. */
    loadPaths: () => Promise<ListedPath[]>
    /** Esc, or reaching for the ledger: close it, keeping what's half-typed. */
    onclose: () => void
    /** Written: the row joins the batch under the line, with the ledger caught up. */
    onsaved: (id: string) => Promise<void> | void
    /** The fresh line is cleared and keeping what carries over: the place puts the cursor in it. */
    onfresh: () => void
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
  }
  let {
    actions,
    open,
    firstRun,
    accounts,
    assumedName,
    loadPaths,
    onclose,
    onsaved,
    onfresh,
    forgetTyping,
  }: Props = $props()

  let fromText = $state('')
  let dateText = $state('')
  let amount = $state('')
  let charged = $state('')
  let arrived = $state('')
  let description = $state('')
  let toText = $state('')
  /** The part the cursor is in, and the one Tab would mark. */
  let active = $state<Part>('amount')
  let error = $state<{ part: Where; words: string } | null>(null)
  let saving = false
  /** A close was asked for while the line was saving: it waits for that row to join the batch. */
  let closing = false
  /** The line has just written a spend: its parts fade in as the fresh one for the next. */
  let fresh = $state(false)

  let dateOpen = $state(false)
  let dateActive = $state<string | null>(null)

  let form: HTMLFormElement | undefined = $state()
  /** Each part's field but the date's (`dateInput`), so the cursor goes to it by part. */
  const fields: Partial<Record<Exclude<Part, 'date'>, { focus(): void }>> = $state({})
  let dateInput: HTMLInputElement | undefined = $state()
  let dateListbox: ReturnType<typeof Listbox<DayChoice>> | undefined = $state()

  /** From as main reads it: an empty one is the account main will assume. */
  const fromRead = $derived(
    fromOf(accounts, fromText.trim() === '' ? (assumedName ?? '') : fromText),
  )
  /** The currency the line asks the charge in. */
  const chargedCode = $derived(chargedIn(accounts, fromRead, toOf(accounts, toText), amount))
  /** Whether the line asks what arrived, and in which code. */
  const arrival = $derived(arrivedIn(accounts, fromRead, toOf(accounts, toText), amount))
  /** The code a bare amount is written in, shown in Amount after what's typed. */
  const bareCode = $derived(
    writtenIn(accounts, fromRead, toOf(accounts, toText), amount, homeCurrency.code),
  )
  const shown = $derived(partsShown(chargedCode !== null, arrival !== null))

  const values = $derived<Record<Part, string>>({
    from: fromText,
    date: dateText,
    amount,
    charged,
    description,
    to: toText,
    arrived,
  })
  const marked = $derived(tabMark(active, values, shown))
  const suggestions = $derived(dateOpen ? dateSuggestions(dateText, todayIn()) : [])

  // The first suggestion is the one Enter takes, until the arrows move it.
  $effect(() => {
    const keys = suggestions.map((choice) => choice.typed)
    if (dateActive === null || !keys.includes(dateActive)) dateActive = keys[0] ?? null
  })

  // Opening the line: the parts From and Date carry over, and the part to start in is the first
  // one still empty. With no accounts yet, every part stays empty to show its example. The ledger
  // gives it the cursor (`focus`) once it's drawn.
  let primed = false
  let wasOpen = untrack(() => open)
  $effect(() => {
    if (open === wasOpen) return
    wasOpen = open
    if (!open) {
      primed = false
      closing = false
      return
    }
    if (primed) return
    primed = true
    untrack(() => {
      if (!firstRun) {
        if (fromText.trim() === '') fromText = assumedName ?? ''
        if (dateText.trim() === '') dateText = 'today'
      }
      error = null
      dateOpen = false
      fresh = false
      // Read the parts afresh: what carried over may not have reached `values` yet.
      active = startPart(
        { from: fromText, date: dateText, amount, charged, description, to: toText, arrived },
        shown,
      )
    })
  })

  export function focus() {
    if (!open) return
    focusPart(startPart(values, shown))
  }

  /** A close asked for, by Esc, Done, a picker's Esc or the list: now, or once the row is in. */
  export function close() {
    if (saving) {
      closing = true
      return
    }
    onclose()
  }

  function focusPart(part: Part) {
    active = part
    if (part === 'date') dateInput?.focus()
    else fields[part]?.focus()
  }

  /** The word a part shows until it's filled: its own, or the example the first time. */
  const word = (part: Part) => (firstRun ? copy.spends.composer.examples[part] : copy.spends.composer.parts[part])

  /** A part's width follows what's in it or, empty, the word it shows. */
  const width = (part: Part) =>
    Math.min(Math.max(values[part].length, word(part).length, 2), part === 'description' ? 40 : 24)

  function clearError(part: Where) {
    if (error?.part === part) error = null
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return
    if (event.key === 'Tab') {
      event.preventDefault()
      dateOpen = false
      focusPart(event.shiftKey ? before(active, shown) : after(active, shown))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      void write()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      dateOpen = false
      close()
    }
  }

  async function write() {
    if (saving) return
    saving = true
    const from = fromOf(accounts, fromText)
    const income = typeof from === 'object' && from !== null
    const written = await actions.write({
      amount,
      ...(chargedCode === null ? {} : { charged }),
      ...(arrival === null ? {} : { arrived }),
      description,
      from,
      to: toOf(accounts, toText),
      date: dateText.trim() === '' ? '' : dayOf(dateText),
    })
    if (!written.ok) {
      saving = false
      closing = false
      error = { part: written.part, words: written.words }
      await tick()
      if (written.part !== 'form') focusPart(written.part)
      return
    }
    // The row joins the batch and the ledger catches up, then the parts carry over and clear, and
    // the cursor goes back to the fresh line — in that order, so it lands on Amount.
    await onsaved(written.id)
    amount = ''
    charged = ''
    arrived = ''
    description = ''
    toText = ''
    error = null
    dateOpen = false
    // The next line starts on the account and day this one used; money coming in doesn't become
    // the account the next spend pays from.
    if (dateText.trim() === '') dateText = 'today'
    if (fromText.trim() === '' || income) fromText = assumedName ?? ''
    forgetTyping()
    saving = false
    if (closing) {
      closing = false
      onclose()
      return
    }
    onfresh()
    // `animationend` clears this, so the next write's fade starts again.
    fresh = true
  }

  /** The parts have faded in: the next write starts their fade again. */
  function faded(event: AnimationEvent) {
    if (event.target instanceof HTMLElement && event.target.classList.contains('part')) {
      fresh = false
    }
  }

  function pickDate(choice: DayChoice | undefined) {
    if (choice === undefined) return
    dateText = choice.typed
    dateOpen = false
    clearError('date')
    focusPart('amount')
  }

  function onDateKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' && !dateOpen) {
      event.preventDefault()
      dateOpen = true
      return
    }
    if (!dateOpen) return
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && dateListbox?.press(event)) return
    if (event.key === 'Enter') {
      const choice = suggestions.find((s) => s.typed === dateActive)
      if (choice !== undefined && choice.typed !== dateText.trim().toLowerCase()) {
        // Enter takes the marked day, empty field or not; on that day already, it sends the line.
        event.preventDefault()
        event.stopPropagation()
        pickDate(choice)
      } else {
        dateOpen = false
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dateOpen = false
      close()
    } else if (event.key === 'Tab') {
      dateOpen = false
    }
  }
</script>

{#if open}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Tab and Esc belong to the whole line) -->
  <form
    bind:this={form}
    class="composer"
    class:example={firstRun}
    class:fresh
    aria-label={copy.spends.write.label}
    {onkeydown}
    onanimationend={faded}
    novalidate
  >
    <span class="new" aria-hidden="true">{copy.spends.composer.pill}</span>

    {#snippet part(name: Part, field: Snippet)}
      <span
        class="part"
        data-part={name}
        class:active={active === name}
        class:next={marked === name}
        class:refused={error?.part === name}
        onfocusin={() => (active = name)}
      >
        <span class="tab" class:shown={marked === name}><Keys key={copy.spends.composer.tab} /></span>
        {@render field()}
      </span>
      {#if error?.part === name}<span class="why" role="alert">{error.words}</span>{/if}
    {/snippet}

    {#snippet fromField()}
      <PathPicker
        bind:this={fields.from}
        id="composer-from"
        name="from"
        mode="from"
        {loadPaths}
        bind:text={fromText}
        label={copy.spends.composer.parts.from}
        placeholder={word('from')}
        listLabel={copy.spends.write.fromList}
        invalid={error?.part === 'from'}
        onchoose={() => clearError('from')}
        newOption={copy.spends.write.newIncome}
        sits="line"
        below={form}
        onclose={close}
      />
    {/snippet}
    {@render part('from', fromField)}

    {#snippet dateField()}
      <input
        bind:this={dateInput}
        id="composer-date"
        name="date"
        bind:value={dateText}
        aria-label={copy.spends.composer.parts.date}
        placeholder={word('date')}
        aria-invalid={error?.part === 'date'}
        aria-autocomplete="list"
        autocomplete="off"
        maxlength="10"
        size={width('date')}
        class="figures"
        onfocus={() => {
          dateOpen = true
          dateInput?.select()
        }}
        onblur={() => (dateOpen = false)}
        oninput={() => {
          dateOpen = true
          dateActive = null
          clearError('date')
        }}
        onkeydown={onDateKey}
      />
    {/snippet}
    {@render part('date', dateField)}

    {#snippet amountField()}
      <input
        bind:this={fields.amount}
        id="composer-amount"
        bind:value={amount}
        name="amount"
        aria-label={copy.spends.composer.parts.amount}
        placeholder={word('amount')}
        aria-invalid={error?.part === 'amount'}
        aria-describedby="composer-amount-code"
        inputmode="decimal"
        autocomplete="off"
        maxlength="64"
        size={width('amount')}
        class="figures"
        onfocus={(event) => event.currentTarget.select()}
        oninput={() => clearError('amount')}
      />
      <span
        id="composer-amount-code"
        class="code figures"
        data-code
        class:none={firstRun || bareCode === null}
        >{bareCode ?? ''}</span
      >
    {/snippet}
    {@render part('amount', amountField)}

    {#if chargedCode !== null}
      {#snippet chargedField()}
        <input
          bind:this={fields.charged}
          id="composer-charged"
          bind:value={charged}
          name="charged"
          aria-label={copy.spends.composer.chargedLabel(chargedCode)}
          placeholder={word('charged')}
          aria-invalid={error?.part === 'charged'}
          inputmode="decimal"
          autocomplete="off"
          maxlength="64"
          size={width('charged')}
          class="figures"
          onfocus={(event) => event.currentTarget.select()}
          oninput={() => clearError('charged')}
        />{chargedCode}
      {/snippet}
      {@render part('charged', chargedField)}
    {/if}

    {#snippet descriptionField()}
      <input
        bind:this={fields.description}
        id="composer-description"
        bind:value={description}
        name="description"
        aria-label={copy.spends.composer.parts.description}
        placeholder={word('description')}
        aria-invalid={error?.part === 'description'}
        autocomplete="off"
        maxlength="500"
        size={width('description')}
        onfocus={(event) => event.currentTarget.select()}
        oninput={() => clearError('description')}
      />
    {/snippet}
    {@render part('description', descriptionField)}

    {#snippet toField()}
      <PathPicker
        bind:this={fields.to}
        id="composer-to"
        name="to"
        mode="to"
        {loadPaths}
        bind:text={toText}
        label={copy.spends.composer.parts.to}
        placeholder={word('to')}
        listLabel={copy.spends.write.toList}
        invalid={error?.part === 'to'}
        onchoose={() => clearError('to')}
        newOption={copy.spends.write.newCategory}
        sits="line"
        below={form}
        onclose={close}
      />
    {/snippet}
    {@render part('to', toField)}

    {#if arrival !== null}
      {#snippet arrivedField()}
        <input
          bind:this={fields.arrived}
          id="composer-arrived"
          bind:value={arrived}
          name="arrived"
          aria-label={copy.spends.composer.arrivedLabel(arrival.code)}
          placeholder={word('arrived')}
          aria-invalid={error?.part === 'arrived'}
          inputmode="decimal"
          autocomplete="off"
          maxlength="64"
          size={width('arrived')}
          class="figures"
          onfocus={(event) => event.currentTarget.select()}
          oninput={() => clearError('arrived')}
        />{arrival.code ?? ''}
      {/snippet}
      {@render part('arrived', arrivedField)}
    {/if}
    {#if error?.part === 'form'}<span class="why" role="alert">{error.words}</span>{/if}

    <Button key={copy.spends.composer.esc} onclick={close}>{copy.spends.composer.done}</Button>

    {#if dateOpen && suggestions.length > 0}
      <span
        class="dates"
        use:floating={form === undefined ? dateInput : { field: dateInput, below: form }}
      >
        <Popover>
          <Listbox
            bind:this={dateListbox}
            items={suggestions}
            idOf={(choice) => choice.typed}
            active={dateActive}
            label={copy.spends.composer.dateList}
            idPrefix="composer-date"
            columns="auto minmax(0, 1fr)"
            owner={dateInput}
            onactive={(key) => (dateActive = key)}
            onpick={(key) => pickDate(suggestions.find((choice) => choice.typed === key))}
          >
            {#snippet row(choice)}
              <span class="shorthand">{choice.typed}</span>
              <span class="means"><Day date={choice.date} full /></span>
            {/snippet}
          </Listbox>
        </Popover>
      </span>
    {/if}
  </form>
{/if}

<style>
  .composer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    /* Off the headings and the list. */
    margin-block: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: var(--border-width) solid var(--color-accent);
    border-radius: calc(var(--radius-control) + 2px);
    /* The ring inside the edge, so it lines up with the list and nothing paints over it. */
    box-shadow: inset 0 0 0 2px var(--color-accent);
    background: var(--color-background);
  }

  .new {
    padding: 0 var(--space-2);
    border-radius: var(--radius-chip);
    font-size: var(--text-small);
    font-weight: var(--weight-label);
    color: var(--color-on-accent);
    background: var(--color-accent);
  }

  /* Each part is a text field over a dotted line; the one typed in takes Field's muted ground,
     and its line turns solid in the accent, a rule heavier inside. */
  .part {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-block-size: 26px;
    min-inline-size: 0;
    padding: 0 var(--space-2);
    border-bottom: calc(2 * var(--border-width)) dotted var(--color-border);
    border-radius: var(--radius-control) var(--radius-control) 0 0;
    white-space: nowrap;
  }

  .part.active {
    background: var(--color-band);
    border-bottom-style: solid;
    border-bottom-color: var(--color-accent);
    box-shadow: inset 0 calc(-1 * var(--border-width)) 0 var(--color-accent);
  }

  /* Hidden, never removed: a node added or taken away beside a field splits Chromium's undo of
     what was typed in it, so one Ctrl+Z would leave the first letter (see #628). */
  .tab {
    display: none;
  }

  .tab.shown {
    display: contents;
  }

  .code {
    flex: none;
    color: var(--color-muted);
  }

  .part.active .code {
    color: inherit;
  }

  .code.none {
    display: none;
  }

  .part.next {
    border-bottom-color: var(--color-muted);
  }

  .part.refused {
    border-bottom-color: var(--color-error);
  }

  .part.refused.active {
    box-shadow: inset 0 calc(-1 * var(--border-width)) 0 var(--color-error);
  }

  input {
    min-inline-size: 2ch;
    flex: 0 1 auto;
    max-inline-size: min(32rem, 100%);
    field-sizing: content;
    padding: 0;
    border: 0;
    font: inherit;
    color: inherit;
    background: none;
  }

  input:focus-visible {
    outline: none;
  }

  input::placeholder {
    color: var(--color-muted);
    opacity: 1;
  }

  .example input::placeholder {
    font-style: italic;
  }

  .figures {
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
  }

  .why {
    padding: 0 var(--space-1);
    border: var(--border-width) solid var(--color-error);
    border-radius: var(--radius-chip);
    font-size: var(--text-small);
    color: var(--color-error);
  }

  .composer > :global(button) {
    margin-inline-start: auto;
  }

  .dates {
    position: absolute;
    /* Above the band that stays over the list, which shares the picker's old z-index. */
    z-index: 2;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    inline-size: max-content;
    min-inline-size: 100%;
    max-inline-size: min(24rem, 90vw);
    /* Shorter where the window has less room, on whichever side it opens. */
    max-height: min(14rem, var(--room, 14rem));
  }

  .shorthand {
    font-family: var(--font-figures);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }

  .means {
    color: var(--color-text);
  }

  /* A fresh line, after a write: its parts fade in as the last one drops into the batch. */
  .fresh .part {
    animation: fresh var(--duration-fade) var(--ease-out);
  }

  @keyframes fresh {
    from {
      opacity: 0;
    }
  }
</style>
