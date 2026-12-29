<script lang="ts">
  // The rows' screen: the accounts written into, Change setup, the rows and the confirm that writes
  // them, with main's answer of which rows it holds already, and asks in each row that could be a
  // transfer the ledger holds which one it is.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Button from '../../parts/Button.svelte'
  import { todayIn } from '../../format'
  import Confirm from './Confirm.svelte'
  import { askingOf, confirmingOf, keepingAsk, nothingNewOf, withMovedTo } from './confirming'
  import JoinPicker from './JoinPicker.svelte'
  import Joins from './Joins.svelte'
  import {
    answeredWith,
    answersFor,
    joiningOf,
    landingOf,
    underRows,
    withJoins,
    type JoinAnswers,
  } from './joining'
  import { knownQuery, linesFor, listedFor, refusedFor } from './known'
  import MovePicker from './MovePicker.svelte'
  import Moves from './Moves.svelte'
  import Preview from './Preview.svelte'
  import type { Answer } from './preview'
  import type { Reading } from './suggest'
  import { holdsImport, shownOf, waitingOf, type Within } from './within'

  type PreviewData = NonNullable<Reading['preview']> & Within

  type Props = {
    /** The place hidden, or an import open over the statement: nothing is asked. */
    hidden: boolean
    /** Which screen Statement shows: the rows' screen only when not the setup. */
    screen: 'setup' | 'rows' | 'kept'
    preview: PreviewData | null
    picked: ListedAccount | null
    names: readonly string[]
    onanswer: (given: Answer) => void
    onsetup: (id: string) => void
    ondone: (words: string, bytes: Uint8Array<ArrayBuffer>) => void
    onrefused: (words: string) => void
  }
  let { hidden, screen, preview, picked, names, onanswer, onsetup, ondone, onrefused }: Props =
    $props()

  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let rowsView: Preview | undefined

  const pickedId = $derived(picked?.id ?? null)
  const known = knownQuery(window.haveFish)
  $effect(() => known.start())

  const keepAsk = keepingAsk()
  const asking = $derived(keepAsk(askingOf(preview, pickedId)))
  $effect(() => {
    if (asking !== null) known.set(asking)
  })
  $effect(() => known.show(!hidden && asking !== null))
  const lines = $derived(linesFor($known.value, asking))
  const listed = $derived(listedFor($known.value, asking))
  const refused = $derived(refusedFor($known.value, asking))
  let answers = $state.raw<JoinAnswers>({ of: null, by: new Map() })
  const joining = $derived(
    joiningOf(listed, preview, picked, answersFor(answers, asking), todayIn()),
  )
  const shown = $derived(shownOf(preview?.within ?? [], lines))
  const waiting = $derived(waitingOf(shown, preview?.unread ?? false))
  const nothing = $derived(nothingNewOf(preview, lines))
  const holds = $derived(holdsImport(preview, waiting))
  const under = $derived(underRows(holds, preview, joining))
  const confirming = $derived(
    confirmingOf(withMovedTo(asking, preview?.movedTo ?? []), picked, nothing),
  )

  function answerJoin(line: number, id: string | null): void {
    if (asking !== null && listed !== null) {
      answers = answeredWith(answers, asking, line, id, listed)
    }
  }

  /** After a press whose part may leave: once main has answered and the page is drawn, a cursor
   * that fell to the page goes to the first row still waiting, else to the rows' list. */
  async function land(): Promise<void> {
    await known.caughtUp()
    await tick()
    const now = document.activeElement
    if (now !== null && now !== document.body) return
    const line = landingOf(under, joining)
    if (line === null) rowsView?.focus()
    else document.getElementById(`import-joined-${line}`)?.focus()
  }

  async function answered(given: Answer): Promise<void> {
    onanswer(given)
    await land()
  }

  function again(): void {
    if (asking === null) return
    known.set(asking)
    void land()
  }

  /** Puts the cursor on the rows' list, as showRows does. */
  export function focus(): void {
    rowsView?.focus()
  }

  /** Whether the rows hold nothing new: Esc puts the preview away only then. */
  export function nothingNew(): boolean {
    return nothing
  }

  const lineOf = (accounts: readonly string[]) =>
    screen === 'kept'
      ? copy.imports.kept.into(copy.imports.accounts(accounts))
      : copy.imports.rows.into(copy.imports.accounts(accounts))
  const bar = $derived(
    preview === null || preview.suggested.length === 0
      ? lineOf(names)
      : `${lineOf(preview.own)}. ${copy.imports.rows.suggested(preview.suggested)}`,
  )
</script>

{#snippet asked(line: number)}
  {@const move = shown.find((one) => one.line === line)}
  {@const question = joining?.questions.get(line)}
  {#if move !== undefined}
    <MovePicker {move} {onanswer} />
  {:else if question !== undefined}
    <JoinPicker {question} onanswer={answerJoin} />
  {/if}
{/snippet}

<div class="rows-screen" hidden={screen === 'setup'}>
  <div class="bar">
    <p>{bar}</p>
    <Button data-swap onclick={() => onsetup('import-account')}>
      {copy.imports.rows.change}
    </Button>
  </div>
  {#if preview !== null}
    {#if screen !== 'setup'}
      <Preview
        bind:this={rowsView}
        file={preview.file}
        result={preview.result}
        held={preview.held}
        known={lines}
        written={preview.written}
        holding={preview.holding}
        readAs={preview.readAs}
        paidRead={preview.mapping.paid !== undefined}
        {asked}
      />
      {#if under === 'moves'}
        <Moves
          waiting={waiting.length}
          first={waiting[0]?.line ?? null}
          unread={preview.unread}
          {onsetup}
        />
      {:else if under === 'joins' && joining !== null}
        <Joins waiting={joining.waiting.length} first={joining.waiting[0] ?? null} />
      {:else if under === null && refused !== null}
        <div class="refused">
          {#key $known.value}<p role="alert">{refused}</p>{/key}
          <Button data-swap onclick={again}>{copy.imports.rows.again}</Button>
        </div>
      {/if}
    {/if}
    {#if confirming !== null && under === 'confirm'}
      <Confirm
        input={withJoins(confirming.asking, joining)}
        {names}
        {ondone}
        {onrefused}
        stop={preview.stop}
        waits={preview.waits}
        waiting={preview.waiting}
        onanswer={answered}
        {onsetup}
      />
    {/if}
  {/if}
</div>

<style>
  .rows-screen {
    min-height: 0;
    display: grid;
    /* The third row keeps Import's height while main answers, so the rows' box doesn't jump. */
    grid-template-rows:
      auto minmax(min-content, 1fr)
      minmax(calc(1lh + 2 * var(--space-1) + 2 * var(--border-width)), auto) auto;
    gap: var(--space-4);
  }

  .rows-screen[hidden] {
    display: none;
  }

  .bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .bar p {
    margin: 0;
  }

  .refused {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .refused p {
    margin: 0;
  }
</style>
