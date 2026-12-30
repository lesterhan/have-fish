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
  import {
    askingOf,
    confirmingOf,
    keepingAsk,
    keepingMoved,
    nothingNewOf,
    withMovedTo,
  } from './confirming'
  import JoinPicker from './JoinPicker.svelte'
  import Joins from './Joins.svelte'
  import {
    answeredWith,
    answersFor,
    forgotten,
    joiningOf,
    landingOf,
    missingOf,
    underRows,
    withJoins,
    type JoinAnswers,
  } from './joining'
  import {
    answeredFor,
    dueFor,
    knownQuery,
    linesFor,
    listedFor,
    refusedFor,
    roomFor,
  } from './known'
  import Missing from './Missing.svelte'
  import MovePicker from './MovePicker.svelte'
  import Moves from './Moves.svelte'
  import Preview from './Preview.svelte'
  import type { Answer } from './preview'
  import RowsBar from './RowsBar.svelte'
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
  const keepMoved = keepingMoved()
  const knownAsk = $derived(keepMoved(withMovedTo(asking, preview?.movedTo ?? [])))
  $effect(() => {
    if (knownAsk !== null) known.set(knownAsk)
  })
  $effect(() => known.show(!hidden && knownAsk !== null))
  const lines = $derived(linesFor($known.value, knownAsk))
  const listed = $derived(listedFor($known.value, knownAsk))
  const refused = $derived(refusedFor($known.value, knownAsk))
  let answers = $state.raw<JoinAnswers>({ of: null, by: new Map() })
  const joining = $derived(
    joiningOf(listed, preview, picked, answersFor(answers, asking), todayIn()),
  )
  const shown = $derived(shownOf(preview?.within ?? [], lines))
  const waiting = $derived(waitingOf(shown, preview?.unread ?? false))
  const nothing = $derived(nothingNewOf(preview, lines))
  const holds = $derived(holdsImport(preview, waiting))
  const heard = $derived(answeredFor($known.value, knownAsk))
  const under = $derived(underRows(holds, preview, joining, heard))
  const confirming = $derived(confirmingOf(knownAsk, picked, nothing))

  function answerJoin(line: number, id: string | null): void {
    if (asking !== null && listed !== null) {
      answers = answeredWith(answers, asking, line, id, listed)
    }
  }

  function wentTo(given: Answer): void {
    if (given.kind === 'movedTo') answers = forgotten(answers, given.line)
    onanswer(given)
  }

  /** After a press whose part may leave: once main has answered and the page is drawn, a cursor
   * that fell to the page goes to the first row still waiting, else to the rows' list. */
  async function land(): Promise<void> {
    await known.caughtUp()
    await tick()
    const now = document.activeElement
    if (now !== null && now !== document.body) return
    const id = landingOf(under, joining, waiting)
    if (id === null) rowsView?.focus()
    else document.getElementById(id)?.focus()
  }

  async function answered(given: Answer): Promise<void> {
    onanswer(given)
    await land()
  }

  function again(): void {
    if (knownAsk === null) return
    known.set(knownAsk)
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
</script>

{#snippet asked(line: number)}
  {@const move = shown.find((one) => one.line === line)}
  {@const question = joining?.questions.get(line)}
  {#if move !== undefined}
    <MovePicker {move} onanswer={wentTo} />
  {/if}
  {#if question !== undefined}
    <JoinPicker {question} onanswer={answerJoin} />
  {/if}
{/snippet}

{#snippet below()}
  <Missing
    said={missingOf(
      waiting.length > 0 ? null : dueFor($known.value, knownAsk),
      joining,
      preview,
      todayIn(),
    )}
    room={roomFor($known.value, knownAsk)}
  />
{/snippet}

<div class="rows-screen" hidden={screen === 'setup'}>
  <RowsBar {screen} {names} {preview} {onsetup} />
  {#if preview !== null}
    {#if screen !== 'setup'}
      <Preview bind:this={rowsView} preview={preview} known={lines} {asked} {below} />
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
