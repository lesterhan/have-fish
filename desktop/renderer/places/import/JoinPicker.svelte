<script lang="ts">
  // The question whether one row is a transfer the ledger holds, drawn in its row.
  import { copy } from '../../../copy'
  import Field from '../../parts/Field.svelte'
  import type { JoinQuestion } from './joining'

  type Props = {
    question: JoinQuestion
    onanswer: (line: number, id: string | null) => void
  }
  let { question, onanswer }: Props = $props()
  const NONE = 'none'
</script>

{#snippet note()}{question.twice}{/snippet}

<div class="pick">
  <Field
    id={`import-joined-${question.line}`}
    label={copy.imports.joins.label}
    note={question.twice === null ? undefined : note}
  >
    {#snippet children(describedby)}
      <select
        id={`import-joined-${question.line}`}
        aria-label={question.name}
        aria-describedby={describedby}
        value={question.chosen === undefined ? '' : (question.chosen ?? NONE)}
        onchange={(event) => {
          const value = event.currentTarget.value
          onanswer(question.line, value === NONE ? null : value)
        }}
      >
        <option value="" disabled>{copy.imports.joins.choose}</option>
        {#each question.options as option (option.id)}
          <option value={option.id}>{option.words}</option>
        {/each}
        <option value={NONE}>{copy.imports.joins.none}</option>
      </select>
    {/snippet}
  </Field>
</div>

<style>
  .pick :global(label),
  .pick :global(p) {
    font-family: var(--font);
    font-size: var(--text-small);
    color: var(--color-muted);
  }

  /* As wide as its words up to half the window, so at 360 wide it ends inside the rows' box. */
  .pick :global(select) {
    font-family: var(--font);
    inline-size: max-content;
    max-inline-size: 50vw;
  }
</style>
