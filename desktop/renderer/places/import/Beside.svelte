<script lang="ts">
  // Beside a setup step: the file as it is while a pick waits, or while its rows can't be read or
  // would be read in the wrong currency; then the rows as read.
  import type { CsvTable } from '@have-fish/core/csv'
  import { copy } from '../../../copy'
  import { BESIDE_LINES, capped } from './lines'
  import Preview from './Preview.svelte'
  import type { previewOf } from './preview'

  type Props = {
    table: CsvTable
    preview: ReturnType<typeof previewOf>
    /** Something is still to pick on the step shown or one before it. */
    waiting: boolean
  }
  let { table, preview, waiting }: Props = $props()
</script>

{#if !waiting && preview !== null && preview.stop === null}
  <Preview
    beside
    file={preview.file}
    result={preview.result}
    held={preview.held}
    known={null}
    written={preview.written}
    movesWaiting={preview.movesWaiting}
    readAs={preview.readAs}
    paidRead={preview.mapping.paid !== undefined}
  />
{:else}
  {@const drawn = capped(table.rows, BESIDE_LINES)}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the box takes the cursor) -->
  <div class="box" tabindex="0" role="region" aria-label={copy.imports.beside.file}>
    <table aria-label={copy.imports.beside.file}>
      <thead>
        <tr>
          {#each table.header as name}
            <th>{name}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each drawn.shown as row (row.line)}
          <tr>
            {#each row.cells as cell}
              <td>{cell}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
    {#if drawn.more > 0}
      <p>{copy.imports.beside.more(drawn.more)}</p>
    {/if}
  </div>
{/if}

<style>
  .box {
    contain: size;
    overflow: auto;
    border: var(--border-width) solid var(--color-rule);
    border-radius: var(--radius-control);
  }

  table {
    inline-size: 100%;
    min-width: 26rem;
    border-collapse: collapse;
    font-size: var(--text-quiet);
  }

  th,
  td {
    padding: var(--space-1) var(--space-3);
    text-align: start;
    vertical-align: top;
    white-space: nowrap;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 1;
    font-size: var(--text-small);
    font-weight: var(--weight-label);
    color: var(--color-muted);
    background: var(--color-background);
    border-block-end: var(--border-width) solid var(--color-rule);
  }

  tbody tr + tr td {
    border-block-start: var(--border-width) solid var(--color-rule);
  }

  p {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-small);
    color: var(--color-muted);
  }
</style>
