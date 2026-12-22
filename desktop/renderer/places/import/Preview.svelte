<script lang="ts">
  // The rows read through the mapping, or every line that can't be read and why.
  import type { LineProblem, StatementRow } from '@have-fish/core/statement'
  import { copy } from '../../../copy'
  import Day from '../../parts/Day.svelte'
  import Money from '../../parts/Money.svelte'
  import { sides } from './importing'

  type Result = { ok: true; rows: StatementRow[] } | { ok: false; lines: LineProblem[] }
  type Props = {
    file: string
    result: Result
    /** The account's currency, for a row in another one and a whole-currency refusal. */
    held: string
  }
  let { file, result, held }: Props = $props()

  function wordsOf(problem: LineProblem): string {
    switch (problem.why) {
      case 'date':
        return copy.imports.lines.date(problem.line, problem.text)
      case 'amount':
        return copy.imports.lines.amount(problem.line, problem.text)
      case 'fits':
        return copy.imports.lines.fits(problem.line, problem.text, held)
    }
  }
</script>

{#if result.ok}
  <section class="preview">
    <p class="summary">{copy.imports.preview.summary(file, result.rows.length)}</p>
    <div class="scroll">
      <table aria-label={copy.imports.preview.label}>
        <thead>
          <tr>
            <th>{copy.imports.columns.date}</th>
            <th>{copy.imports.columns.description}</th>
            <th>{copy.imports.preview.out}</th>
            <th>{copy.imports.preview.in}</th>
          </tr>
        </thead>
        <tbody>
          {#each result.rows as row (row.line)}
            {@const side = sides(row.amount)}
            <tr>
              <td><Day date={row.date} /></td>
              <td class="bank">
                <span>{row.description}</span>
                {#if row.currency !== held}
                  <span class="other">{copy.imports.preview.other(row.currency, held)}</span>
                {/if}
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
          {/each}
        </tbody>
      </table>
    </div>
  </section>
{:else}
  <section class="preview unread">
    <p class="unread-words">{copy.imports.preview.unread(file)}</p>
    <ul>
      {#each result.lines as problem (problem.line)}
        <li>{wordsOf(problem)}</li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .preview {
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    align-content: start;
    gap: var(--space-3);
  }

  .summary {
    margin: 0;
    font-size: var(--text-quiet);
    color: var(--color-muted);
  }

  .scroll {
    min-height: 0;
    overflow: auto;
    border: var(--border-width) solid var(--color-rule);
    border-radius: var(--radius-control);
  }

  table {
    inline-size: 100%;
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

  .other {
    font-family: var(--font);
    font-size: var(--text-small);
    color: var(--color-muted);
  }

  .amount {
    white-space: nowrap;
  }

  .unread {
    grid-template-rows: none;
  }

  .unread-words {
    margin: 0;
  }

  ul {
    margin: 0;
    padding-inline-start: var(--space-5);
    display: grid;
    gap: var(--space-1);
    font-family: var(--font-code);
  }
</style>
