<script lang="ts">
  // The Import place: the statement being read, the imports written, and one opened to sort.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { LedgerStore } from '../../ledger/ledger'
  import { query } from '../../ledger/query'
  import type { SpendActions } from '../../ledger/spendActions'
  import HeldSpends from '../../ledger/HeldSpends.svelte'
  import Header from '../../parts/Header.svelte'
  import Notice from '../../parts/Notice.svelte'
  import ImportList from './ImportList.svelte'
  import RemoveImport from './RemoveImport.svelte'
  import Statement from './Statement.svelte'
  import { loadWords, openedLine } from './importing'
  import { rowsLeft } from './rows'

  type Props = {
    hidden: boolean
    /** Every list this place shows, shared with the others. */
    ledger: LedgerStore
    /** What a spend can do, shared with the others. */
    actions: SpendActions
  }
  let { hidden, ledger, actions }: Props = $props()

  let error = $state<string | null>(null)
  /** The load failure I put away; a different one shows again. */
  let dismissed = $state<string | null>(null)
  /** The import opened to sort, by id; null on the list. */
  let openedId = $state<string | null>(null)
  let reading = $state<string | null>(null)
  let held: HeldSpends | undefined = $state()
  let statement: Statement | undefined
  let picker: ImportList | undefined
  let remover: RemoveImport | undefined

  const listed = query(window.haveFish, ['import.list'], (ask) => ask('import.list', {}))
  listed.set({})
  $effect(() => listed.start())
  $effect(() => listed.show(!hidden))

  const rows = query(window.haveFish, ['import.rows', 'transaction.get'], rowsLeft)
  $effect(() => rows.start())
  $effect(() => rows.show(!hidden && openedId !== null))

  const opened = $derived(
    openedId === null ? null : ($listed.value?.find((item) => item.id === openedId) ?? null),
  )
  // An import that leaves the list (undone) goes back to the list, as Esc does.
  $effect(() => {
    if (!hidden && openedId !== null && opened === null) backToList()
  })

  const line = $derived(opened === null ? '' : openedLine(opened))
  const shown = $derived($rows.value?.id === openedId ? $rows.value.rows : [])

  /** Why the lists or the rows couldn't load, until they next do. */
  const unloaded = $derived(loadWords($listed.failure, $rows.failure, openedId !== null))
  /** A refusal stays until I put it away, as does a load failure. */
  const notice = $derived(error ?? (unloaded !== dismissed ? unloaded : null))

  function dismiss() {
    if (error !== null) error = null
    else dismissed = unloaded
  }

  /** Back to the list, its Imports list or the drop target taking the cursor. */
  function backToList() {
    openedId = null
    void tick().then(() => {
      if (($listed.value?.length ?? 0) > 0) picker?.focus()
      else statement?.focus()
    })
  }

  /** Opens an import: its rows ask, then the list takes the cursor. */
  async function open(id: string) {
    openedId = id
    rows.set(id)
    await tick()
    held?.focus()
  }

  /** Esc that nothing inside took: back to the list of imports, the import still selected. */
  function escape(event: KeyboardEvent) {
    if (event.defaultPrevented || event.key !== 'Escape' || openedId === null) return
    event.preventDefault()
    backToList()
  }

  /** After a write: the ledger's lists, the rows and the list of imports, as they are now. */
  async function saved() {
    await ledger.caughtUp()
    await Promise.all([rows.caughtUp(), listed.caughtUp()])
  }

  /** After a removal or its ask put away: the list as it is now, and the cursor back on it. */
  async function settled(removed: string[] | null) {
    if (removed !== null) picker?.removed(removed)
    await listed.caughtUp()
    if (opened !== null) held?.focus()
    else backToList()
  }

  /** Coming here from another place, or from Ctrl+I: the rows when open, else the drop target. */
  export function focus() {
    if (openedId !== null) held?.focus()
    else statement?.focus()
  }

  /** After an undo or redo: the rows as they are now, with the spend that came back selected. */
  export async function show(id: string): Promise<void> {
    if (openedId === null) return
    await rows.caughtUp()
    if (openedId !== null) held?.select(id)
  }

  /** An undo or redo refused while this place is showing. */
  export function refused(words: string) {
    error = words
  }

  /** Remove from the menu: the opened import's selected spend, gone. */
  export async function remove() {
    if (openedId !== null) await held?.remove()
  }

  /** R from the menu: the opened import's selected row's To, as a path picker. */
  export function refile() {
    if (openedId !== null) held?.refile()
  }

  /** P from the menu: the opened import's open spend's postings, shown or hidden. */
  export function postings() {
    if (openedId !== null) held?.postings()
  }

  /** Whether an import is open to sort; an undo stays here only then. */
  export function sorting(): boolean {
    return openedId !== null
  }
</script>

<main class="import" {hidden}>
  <section class="place" aria-label={copy.imports.title}>
    <div class="top">
      <Header title={opened?.file ?? reading ?? copy.imports.title} {line} />
      {#if notice}<Notice words={notice} ondismiss={dismiss} />{/if}
      <RemoveImport
        bind:this={remover}
        {opened}
        onrefused={refused}
        ondone={(removed) => void settled(removed)}
      />
    </div>
    <div class="reading" hidden={openedId !== null}>
      <Statement
        bind:this={statement}
        bind:file={reading}
        {ledger}
        onrefused={refused}
        hidden={hidden || openedId !== null}
      >
        {#snippet idle()}
          <ImportList
            bind:this={picker}
            imports={$listed.value ?? []}
            onopen={(id) => void open(id)}
            onremove={(item) => void remover?.ask(item)}
          />
        {/snippet}
      </Statement>
    </div>
    {#if openedId !== null}
      <!-- svelte-ignore a11y_no_static_element_interactions (Esc closes the import) -->
      <div class="spends" onkeydown={escape}>
        <HeldSpends
          bind:this={held}
          {shown}
          {ledger}
          {actions}
          reading={undefined}
          words={{ list: copy.imports.opened.label, card: copy.imports.opened.card, empty: copy.imports.opened.empty }}
          idPrefix="import-row"
          cardPrefix="import-pane"
          onSaved={saved}
          onrefused={refused}
        />
      </div>
    {/if}
  </section>
</main>

<style>
  main {
    min-height: 0;
    display: grid;
    padding: var(--space-4);
  }

  main[hidden] {
    display: none;
  }

  .place {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas:
      'top'
      'list';
    align-content: start;
    gap: var(--space-4);
  }

  .top {
    grid-area: top;
    display: grid;
    gap: var(--space-3);
  }

  .reading {
    grid-area: list;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
  }

  .reading[hidden] {
    display: none;
  }

  .spends {
    grid-area: list;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
    grid-template-areas: 'list' '.';
    min-height: 0;
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    main {
      padding: var(--space-3);
    }
  }
</style>
