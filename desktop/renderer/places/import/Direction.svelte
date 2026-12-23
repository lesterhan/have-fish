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

  const chose =
    (side: 'out' | 'in') =>
    (event: Event & { currentTarget: HTMLSelectElement }) =>
      onword(side, event.currentTarget.value)
</script>

{#snippet rest()}{copy.imports.direction.rest(inWord ?? '')}{/snippet}

{#snippet choices(
  describedby: string | undefined,
  id: string,
  name: string,
  value: string,
  options: readonly string[],
  onchange: (event: Event & { currentTarget: HTMLSelectElement }) => void,
)}
  <select {id} {name} aria-describedby={describedby} {value} {onchange}>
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
      {@render choices(describedby, 'import-out', 'out-word', outWord ?? '', words, chose('out'))}
    {/snippet}
  </Field>
</div>

{#if words.length > 2}
  <div class="column">
    <Field id="import-in" label={copy.imports.direction.in}>
      {#snippet children(describedby)}
        {@render choices(
          describedby,
          'import-in',
          'in-word',
          inWord ?? '',
          words.filter((word) => word !== outWord),
          chose('in'),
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
