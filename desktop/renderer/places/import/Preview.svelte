<script lang="ts">
  // The rows read through the mapping, or every line that can't be read and why; beside a setup
  // step, only the first of them.
  import type { StatementRead, StatementRow } from '@have-fish/core/statement'
  import type { Snippet } from 'svelte'
  import { copy } from '../../../copy'
  import Day from '../../parts/Day.svelte'
  import Money from '../../parts/Money.svelte'
  import { BESIDE_LINES, capped, inLineOrder, problemWords, sides } from './lines'
  import { summaryOf } from './known'

  type Props = {
    file: string
    result: StatementRead
    /** The account's currency, for a row in another one and a whole-currency refusal. */
    held: string
    /** The lines main says are in the ledger already; null until it answers. */
    known: ReadonlySet<number> | null
    /** The currencies written into. */
    written: readonly string[]
    /**
     * The lines left out that hold the import: a move waiting for an account, a word not yet
     * said, or a row that stops it.
     */
    holding: ReadonlySet<number>
    /** The currency of the account that read each line, where not Into's. */
    readAs: ReadonlyMap<number, string>
    /** Whether Target amount is read: false while it or Target currency is None. */
    paidRead: boolean
    /** Beside a setup step: named for that, and only its first lines drawn. */
    beside?: boolean
    /** On the rows' screen: what a row is asked, drawn in its row: where a move within one
     * currency went, or whether a row is a transfer the ledger holds. */
    asked?: Snippet<[line: number]>
  }
  let {
    file,
    result,
    held,
    known,
    written,
    holding,
    readAs,
    paidRead,
    beside = false,
    asked,
  }: Props = $props()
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
  {#if result.ok}
    <p class="summary">
      {summaryOf(file, result.rows, known, result.neither.length, holding.size)}
    </p>
  {:else}
    <p class="unread-words">{copy.imports.preview.unread(file)}</p>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the rows' box takes the cursor) -->
  <div
    class="scroll"
    bind:this={box}
    tabindex="0"
    role="region"
    aria-label={beside ? copy.imports.beside.read : copy.imports.preview.label}
  >
    {#if result.ok}
      {@const drawn = capped(
        inLineOrder(result.rows, result.neither),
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
                        {#if paidRead}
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
                    {#if !written.includes(row.currency)}
                      <span class="other"
                        >{beside
                          ? copy.imports.beside.other(row.currency)
                          : copy.imports.preview.other(row.currency, held)}</span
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
                        {copy.imports.preview.feeOther(row.word, readAs.get(row.line) ?? held)}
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
                        {holding.has(row.line)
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
    {:else}
      {@const drawn = capped(result.lines, beside ? BESIDE_LINES : null)}
      <ul>
        {#each drawn.shown as problem (problem.line)}
          <li>{problemWords(problem, held)}</li>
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
    contain: size;
    overflow: auto;
    border: var(--border-width) solid var(--color-rule);
    border-radius: var(--radius-control);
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
