<script lang="ts">
  // The status column's words, each sorted as went through or not; or why it can't be.
  import { copy } from '../../../copy'
  import Field from '../../parts/Field.svelte'
  import type { StatusSort } from './importing'
  import { MAX_WORDS } from './words'

  type Props = {
    column: string
    sorts: readonly StatusSort[] | undefined
    onsort: (word: string, went: boolean) => void
  }
  let { column, sorts, onsort }: Props = $props()
</script>

{#if sorts === undefined}
  <p class="more">{copy.imports.status.more(column, MAX_WORDS)}</p>
{:else}
  {#each sorts as sort, index (sort.word)}
    <div class="column">
      <Field id={`import-status-${index}`} label={sort.word}>
        {#snippet children(describedby)}
          <select
            id={`import-status-${index}`}
            name={`status-${index}`}
            aria-describedby={describedby}
            value={sort.went === null ? '' : sort.went ? 'through' : 'out'}
            onchange={(event) => onsort(sort.word, event.currentTarget.value === 'through')}
          >
            <option value="" disabled>{copy.imports.status.choose}</option>
            <option value="through">{copy.imports.status.through}</option>
            <option value="out">{copy.imports.status.out}</option>
          </select>
        {/snippet}
      </Field>
    </div>
  {/each}
{/if}

<style>
  .column {
    min-width: 0;
  }

  .more {
    grid-column: 1 / -1;
    margin: 0;
  }
</style>
