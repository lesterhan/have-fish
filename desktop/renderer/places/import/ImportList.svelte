<script lang="ts">
  // The imports written, newest first: each with its file, account, days and what is left to sort.
  import { copy } from '../../../copy'
  import type { ListedImport } from '../../../shared/commands'
  import Day from '../../parts/Day.svelte'
  import Listbox from '../../parts/Listbox.svelte'

  type Props = {
    imports: ListedImport[]
  }
  let { imports }: Props = $props()

  let selectedId = $state<string | null>(null)
  const active = $derived(
    imports.some((item) => item.id === selectedId) ? selectedId : (imports[0]?.id ?? null),
  )

  function stands(item: ListedImport): string {
    if (item.state === 'finished') return copy.imports.list.finished
    return item.left > 0 ? copy.imports.list.left(item.left) : copy.imports.list.sorted
  }
</script>

{#if imports.length > 0}
  <div class="imports">
    <Listbox
      items={imports}
      idOf={(item) => item.id}
      {active}
      label={copy.imports.list.label}
      idPrefix="import"
      columns="minmax(0, 1.5fr) minmax(0, 1fr) max-content max-content"
      onactive={(id) => (selectedId = id)}
      onpick={(id) => (selectedId = id)}
    >
      {#snippet row(item)}
        <span data-cell="file">{item.file}</span>
        <span data-cell="account">{item.account ?? copy.imports.list.noAccount}</span>
        <span data-cell="days"
          >{#if item.from === item.to}<Day date={item.from} />{:else}<Day
              date={item.from}
              until={item.to}
            />{/if}</span
        >
        <span data-cell="state">{stands(item)}</span>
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
