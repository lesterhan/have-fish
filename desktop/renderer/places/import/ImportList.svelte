<script lang="ts">
  // The imports written, newest first: each with its file, account, days and what is left to sort.
  import { copy } from '../../../copy'
  import type { ListedImport } from '../../../shared/commands'
  import Day from '../../parts/Day.svelte'
  import Hint from '../../parts/Hint.svelte'
  import Listbox from '../../parts/Listbox.svelte'

  type Props = {
    imports: ListedImport[]
    /** An import opened: Enter on the list, or a click on the row already selected. */
    onopen: (id: string) => void
  }
  let { imports, onopen }: Props = $props()

  let listbox: ReturnType<typeof Listbox<ListedImport>> | undefined = $state()
  let selectedId = $state<string | null>(null)
  const active = $derived(
    imports.some((item) => item.id === selectedId) ? selectedId : (imports[0]?.id ?? null),
  )

  /** Puts the cursor on the list. */
  export function focus() {
    listbox?.focus()
  }

  function stands(item: ListedImport): string {
    if (item.state === 'finished') return copy.imports.list.finished
    return item.left > 0 ? copy.imports.list.left(item.left) : copy.imports.list.sorted
  }

  /** Enter opens the row drawn selected; other keys move the list's own cursor. */
  function onkey(event: KeyboardEvent): boolean {
    if (event.key !== 'Enter' || active === null) return false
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
