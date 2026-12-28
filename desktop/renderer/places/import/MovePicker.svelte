<script lang="ts">
  // The picker for where one move within one currency went, drawn in its row.
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import Field from '../../parts/Field.svelte'
  import Keys from '../../parts/Keys.svelte'
  import type { Answer } from './preview'
  import { moveName, type WithinMove } from './within'

  type Props = {
    move: WithinMove
    onanswer: (given: Answer) => void
  }
  let { move, onanswer }: Props = $props()
</script>

{#snippet note()}{copy.imports.moves.noOther(move.currency)} <Keys action="addAccount" />{copy.imports
    .to.picksStay}{/snippet}

<div class="pick">
  <Field
    id={`import-moved-${move.line}`}
    label={copy.imports.moves.wentTo}
    note={move.options.length === 0 ? note : undefined}
  >
    {#snippet children(describedby)}
      <select
        id={`import-moved-${move.line}`}
        aria-label={moveName(move, todayIn())}
        aria-describedby={describedby}
        value={move.chosen ?? ''}
        onchange={(event) =>
          onanswer({ kind: 'movedTo', line: move.line, accountId: event.currentTarget.value })}
      >
        <option value="" disabled>{copy.imports.account.choose}</option>
        {#each move.options as option (option.id)}
          <option value={option.id}>{option.name}</option>
        {/each}
      </select>
    {/snippet}
  </Field>
</div>

<style>
  .pick {
    display: grid;
    gap: var(--space-1);
  }

  .pick :global(label),
  .pick :global(p) {
    margin: 0;
    font-size: var(--text-small);
    color: var(--color-muted);
  }

  .pick :global(select) {
    font-family: var(--font);
  }
</style>
