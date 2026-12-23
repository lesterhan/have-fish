<script lang="ts">
  // The words of the in or out column: the one for money out, and the one for money in.
  import { copy } from '../../../copy'
  import Field from '../../parts/Field.svelte'

  type Props = {
    words: readonly string[]
    outWord: string | undefined
    inWord: string | null | undefined
    moveWord: string | undefined
    onword: (side: 'out' | 'in' | 'move', word: string) => void
  }
  let { words, outWord, inWord, moveWord, onword }: Props = $props()
</script>

{#snippet rest()}{copy.imports.direction.rest(inWord ?? '')}{/snippet}

{#snippet choices(
  side: 'out' | 'in' | 'move',
  describedby: string | undefined,
  value: string,
  options: readonly string[],
)}
  <select
    id="import-{side}"
    name="{side}-word"
    aria-describedby={describedby}
    {value}
    onchange={(event) => onword(side, event.currentTarget.value)}
  >
    <option value="" disabled>{copy.imports.direction.choose}</option>
    {#each options as option (option)}
      <option value={option}>{option}</option>
    {/each}
  </select>
{/snippet}

<div class="column">
  <Field
    id="import-out"
    label={copy.imports.direction.out}
    note={words.length === 2 && outWord !== undefined && inWord !== null && inWord !== undefined
      ? rest
      : undefined}
  >
    {#snippet children(describedby)}
      {@render choices('out', describedby, outWord ?? '', words)}
    {/snippet}
  </Field>
</div>

{#if words.length > 2}
  <div class="column">
    <Field id="import-in" label={copy.imports.direction.in}>
      {#snippet children(describedby)}
        {@render choices(
          'in',
          describedby,
          inWord ?? '',
          words.filter((word) => word !== outWord),
        )}
      {/snippet}
    </Field>
  </div>
{/if}

{#if words.length > 1}
  <div class="column">
    <Field id="import-move" label={copy.imports.direction.move}>
      {#snippet children(describedby)}
        <select
          id="import-move"
          name="move-word"
          aria-describedby={describedby}
          value={moveWord ?? ''}
          onchange={(event) => onword('move', event.currentTarget.value)}
        >
          <option value="">{copy.imports.direction.noMove}</option>
          {#each words.filter((word) => word !== outWord) as word (word)}
            <option value={word}>{word}</option>
          {/each}
        </select>
      {/snippet}
    </Field>
  </div>
{/if}

<style>
  .column {
    min-width: 0;
  }
</style>
