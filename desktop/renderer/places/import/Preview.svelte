<script lang="ts">
  // The rows read through the mapping, or every line that can't be read and why; beside a setup
  // step, only the first of them.
  import type { StatementRow } from '@have-fish/core/statement'
  import type { Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import Day from '../../parts/Day.svelte'
  import Money from '../../parts/Money.svelte'
  import { BESIDE_LINES, capped, inLineOrder, problemWords, sides } from './lines'
  import { summaryOf } from './known'
  import type { previewOf } from './preview'

  type Props = {
    /** The file as read, with its rows, what holds them and the accounts written into. */
    preview: NonNullable<ReturnType<typeof previewOf>>
    /** The lines main says are in the ledger already; null until it answers. */
    known: ReadonlySet<number> | null
    /** Beside a setup step: named for that, and only its first lines drawn. */
    beside?: boolean
    /** On the rows' screen: what a row is asked, drawn in its row: where a move within one
     * currency went, or whether a row is a transfer the ledger holds. */
    asked?: Snippet<[line: number]>
    /** On the rows' screen: what is told inside the rows' box, after the rows. */
    below?: Snippet
  }
  let { preview, known, beside = false, asked, below }: Props = $props()
  // svelte-ignore non_reactive_update (a bound element, read only when taking focus)
  let box: HTMLDivElement | undefined
  const movesWithin = (row: StatementRow): boolean =>
    row.move !== undefined && row.move.currency === row.currency

  /** Puts the cursor on the rows' scroll box. */
  export function focus() {
    box?.focus()
  }
</script>

{#snippet more(left: number)}
  {#if left > 0}
    <p>{copy.imports.beside.more(left)}</p>
  {/if}
{/snippet}

<section class="preview" class:beside>
  {#if preview.result.ok}
    <p class="summary">
      {summaryOf(
        preview.file,
        preview.result.rows,
        known,
        preview.result.neither.length,
        preview.holding.size,
      )}
    </p>
  {:else}
    <p class="unread-words">{copy.imports.preview.unread(preview.file)}</p>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the rows' box takes the cursor) -->
  <div
    class="scroll"
    bind:this={box}
    tabindex="0"
    role="region"
    aria-label={beside ? copy.imports.beside.read : copy.imports.preview.label}
  >
    {#if preview.result.ok}
      {@const drawn = capped(
        inLineOrder(preview.result.rows, preview.result.neither),
        beside ? BESIDE_LINES : null,
      )}
      <table aria-label={beside ? copy.imports.beside.read : copy.imports.preview.label}>
        <thead>
          <tr>
            <th>{copy.imports.columns.date}</th>
            <th>{copy.imports.columns.description}</th>
            <th>{copy.imports.preview.out}</th>
            <th>{copy.imports.preview.in}</th>
          </tr>
        </thead>
        <tbody>
          {#each drawn.shown as row (row.line)}
            {#if 'amount' in row}
              {@const side = sides(row.amount)}
              {@const knownRow = known?.has(row.line) ?? false}
              <tr class:known={knownRow}>
                <td><Day date={row.date} /></td>
                <td>
                  <div class="bank">
                    <span>{row.description}</span>
                    {#if knownRow}
                      <span class="known">{copy.imports.preview.known}</span>
                    {/if}
                    {#if row.paid !== undefined}
                      <span class="paid"
                        >{copy.imports.preview.paid} <Money of={row.paid} code /></span
                      >
                    {/if}
                    {#if row.move !== undefined}
                      {#if movesWithin(row)}
                        {#if preview.mapping.paid !== undefined}
                          <span class="move"
                            >{copy.imports.preview.arrives} <Money of={row.move} code /></span
                          >
                          <span class="other">{copy.imports.preview.moveWithin(row.currency)}</span>
                          {@render asked?.(row.line)}
                        {:else}
                          <span class="other">{copy.imports.preview.moveUnread}</span>
                        {/if}
                      {:else}
                        <span class="move"
                          >{copy.imports.preview.arrives} <Money of={row.move} code /></span
                        >
                      {/if}
                    {/if}
                    {#if row.fee !== undefined}
                      <span class="fee"
                        >{copy.imports.preview.fee} <Money
                          of={{ amount: row.fee.amount, currency: row.currency }}
                          code
                        /></span
                      >
                    {/if}
                    {#if !preview.written.includes(row.currency)}
                      <span class="other"
                        >{beside
                          ? copy.imports.beside.other(row.currency)
                          : copy.imports.preview.other(row.currency, preview.held)}</span
                      >
                    {/if}
                    {#if row.move === undefined}
                      {@render asked?.(row.line)}
                    {/if}
                  </div>
                </td>
                <td class="amount">
                  {#if side.out !== null}
                    <Money of={{ amount: side.out, currency: row.currency }} way="out" column />
                  {/if}
                </td>
                <td class="amount">
                  {#if side.in !== null}
                    <Money of={{ amount: side.in, currency: row.currency }} way="in" column />
                  {/if}
                </td>
              </tr>
            {:else}
              <tr>
                <td>{#if row.date !== ''}<Day date={row.date} />{/if}</td>
                <td>
                  <div class="bank">
                    <span>{row.description}</span>
                    <span class="other"
                      >{#if row.why === 'status'}
                        {copy.imports.preview.notThrough(row.word)}
                      {:else if row.why === 'fee'}
                        {copy.imports.preview.feeOther(
                          row.word,
                          preview.readAs.get(row.line) ?? preview.held,
                        )}
                      {:else if row.why === 'arrived'}
                        {copy.imports.preview.arrived(row.word)}
                      {:else if row.why === 'zero'}
                        {copy.imports.preview.zero}
                      {:else if row.why === 'zeroFee'}
                        {copy.imports.preview.zeroFee}
                      {:else if row.why === 'move'}
                        {beside
                          ? copy.imports.beside.moveNone(row.word)
                          : copy.imports.preview.moveNone(row.word)}
                      {:else}
                        {preview.holding.has(row.line)
                          ? beside
                            ? copy.imports.beside.word(row.word)
                            : copy.imports.preview.wordWaits(row.word)
                          : copy.imports.preview.neither(row.word)}
                      {/if}</span
                    >
                  </div>
                </td>
                <td class="amount"></td>
                <td class="amount"></td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
      {@render more(drawn.more)}
      {@render below?.()}
    {:else}
      {@const drawn = capped(preview.result.lines, beside ? BESIDE_LINES : null)}
      <ul>
        {#each drawn.shown as problem (problem.line)}
          <li>{problemWords(problem, preview.held)}</li>
        {/each}
      </ul>
      {@render more(drawn.more)}
    {/if}
  </div>
</section>

<style>
  .preview {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(7.5rem, 1fr);
    align-content: start;
    gap: var(--space-3);
  }

  .preview.beside {
    grid-template-rows: auto minmax(0, 1fr);
  }

  .summary {
    margin: 0;
    font-size: var(--text-quiet);
    color: var(--color-muted);
  }

  /* Sized without its rows, so the place's shortest height is the summary's lines and 7.5rem. */
  .scroll {
    container: rows / size;
    overflow: auto;
    border: var(--border-width) solid var(--color-rule);
    border-radius: var(--radius-control);
  }

  @container rows (min-height: 15.1rem) {
    /* A picker scrolled to by the cursor stops above the count's line (38.6px). */
    .scroll:has(:global(.room)) :global(select) {
      scroll-margin-block-end: 2.45rem;
    }
  }

  .scroll > p {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-small);
    color: var(--color-muted);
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

  .bank {
    display: grid;
    gap: var(--space-1);
    font-family: var(--font-code);
  }

  .other,
  span.known,
  .paid,
  .fee,
  .move {
    font-family: var(--font);
    font-size: var(--text-small);
    color: var(--color-muted);
  }

  /* Money gives an In amount its own colour, so a known row mutes that too. */
  tr.known,
  tr.known :global(.money) {
    color: var(--color-muted);
  }

  .amount {
    white-space: nowrap;
  }

  .unread-words {
    margin: 0;
  }

  ul {
    margin: 0;
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-5);
    display: grid;
    gap: var(--space-1);
    font-family: var(--font-code);
  }
</style>
