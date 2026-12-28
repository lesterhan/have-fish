<script lang="ts">
  // The picker for where one move within one currency went, drawn in its row.
  import { copy } from '../../../copy'
  import { todayIn } from '../../format'
  import Keys from '../../parts/Keys.svelte'
  import type { Answer } from './preview'
  import { moveName, type WithinMove } from './within'

  type Props = {
    move: WithinMove
    onanswer: (given: Answer) => void
  }
  let { move, onanswer }: Props = $props()
</script>

<div class="pick">
  <span class="went">{copy.imports.moves.wentTo}</span>
  <select
    id={`import-moved-${move.line}`}
    aria-label={moveName(move, todayIn())}
    aria-describedby={move.options.length === 0 ? `import-moved-${move.line}-note` : undefined}
    value={move.chosen ?? ''}
    onchange={(event) =>
      onanswer({ kind: 'movedTo', line: move.line, accountId: event.currentTarget.value })}
  >
    <option value="" disabled>{copy.imports.account.choose}</option>
    {#each move.options as option (option.id)}
      <option value={option.id}>{option.name}</option>
    {/each}
  </select>
  {#if move.options.length === 0}
    <p id={`import-moved-${move.line}-note`}>
      {copy.imports.moves.noOther(move.currency)}
      <Keys action="addAccount" />
      {copy.imports.to.picksStay}
    </p>
  {/if}
</div>

<style>
  .pick {
    display: grid;
    gap: var(--space-1);
  }

  .went,
  p {
    margin: 0;
    font-family: var(--font);
    font-size: var(--text-quiet);
    color: var(--color-muted);
  }
</style>
