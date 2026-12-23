<script lang="ts">
  // The words of the in or out column: the one for money out, and the one for money in.
  import { copy } from '../../../copy'
  import Field from '../../parts/Field.svelte'

  type Props = {
    words: readonly string[]
    outWord: string | undefined
    inWord: string | null | undefined
    onword: (side: 'out' | 'in', word: string) => void
  }
  let { words, outWord, inWord, onword }: Props = $props()
</script>

{#snippet rest()}{copy.imports.direction.rest(inWord ?? '')}{/snippet}

{#snippet choices(
  side: 'out' | 'in',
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

<style>
  .column {
    min-width: 0;
  }
</style>
