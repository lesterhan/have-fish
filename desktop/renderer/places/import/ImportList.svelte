<script lang="ts">
  // The imports written, newest first: each with its file, account, days and what is left to sort.
  import { copy } from '../../../copy'
  import type { ListedImport } from '../../../shared/commands'
  import { kept, afterRemoving } from '../../ledger/selection'
  import Day from '../../parts/Day.svelte'
  import Hint from '../../parts/Hint.svelte'
  import Listbox from '../../parts/Listbox.svelte'
  import { windowKeyOf } from '../../shortcuts'
  import { leftWords } from './importing'

  type Props = {
    imports: ListedImport[]
    /** An import opened: Enter on the list, or a click on the row already selected. */
    onopen: (id: string) => void
    /** Delete on the import drawn selected. */
    onremove: (item: ListedImport) => void
  }
  let { imports, onopen, onremove }: Props = $props()

  let listbox: ReturnType<typeof Listbox<ListedImport>> | undefined = $state()
  let selectedId = $state<string | null>(null)
  let instead: string | null = null
  const active = $derived(kept(imports, selectedId, instead))

  /** Puts the cursor on the list. */
  export function focus() {
    listbox?.focus()
  }

  /** After a removal: the line below the one drawn selected not among `ids`, else above. */
  export function removed(ids: string[]) {
    if (active === null || !ids.includes(active)) return
    const lines = imports.filter((item) => item.id === active || !ids.includes(item.id))
    instead = afterRemoving(lines, active)
  }

  function stands(item: ListedImport): string {
    if (item.state === 'finished') return copy.imports.list.finished
    return leftWords(item.left)
  }

  /** Enter opens the row drawn selected, Delete removes its file; other keys move the cursor. */
  function onkey(event: KeyboardEvent): boolean {
    if (active === null) return false
    if (windowKeyOf(event) === 'remove') {
      const item = imports.find((one) => one.id === active)
      if (item === undefined) return false
      event.preventDefault()
      onremove(item)
      return true
    }
    if (event.key !== 'Enter') return false
    event.preventDefault()
    onopen(active)
    return true
  }
</script>

{#if imports.length > 0}
  <div class="imports">
    <Listbox
      bind:this={listbox}
      items={imports}
      idOf={(item) => item.id}
      {active}
      label={copy.imports.list.label}
      idPrefix="import"
      columns="minmax(0, 1.5fr) minmax(0, 1fr) max-content max-content"
      onactive={(id) => (selectedId = id)}
      onpick={(id) => (id === active ? onopen(id) : (selectedId = id))}
      {onkey}
    >
      {#snippet row(item)}
        <span data-cell="file">{item.file}</span>
        <span data-cell="account">{item.account ?? copy.imports.list.noAccount}</span>
        <span data-cell="days"
          ><Day date={item.from} until={item.to === item.from ? undefined : item.to} /></span
        >
        <span data-cell="state">{stands(item)}</span>
      {/snippet}
      {#snippet hint()}
        <Hint key={copy.spends.list.enter} icon="list-details" word={copy.imports.list.open} />
        <Hint action="remove" word={copy.imports.remove.action} />
      {/snippet}
    </Listbox>
  </div>
{/if}

<style>
  .imports {
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
  }
</style>
