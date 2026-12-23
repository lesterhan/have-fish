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

  function choseOut(event: Event & { currentTarget: HTMLSelectElement }) {
    onword('out', event.currentTarget.value)
  }

  function choseIn(event: Event & { currentTarget: HTMLSelectElement }) {
    onword('in', event.currentTarget.value)
  }
</script>

{#snippet outChoices(describedby: string | undefined)}
  <select
    id="import-out"
    name="out-word"
    aria-describedby={describedby}
    value={outWord ?? ''}
    onchange={choseOut}
  >
    <option value="" disabled>{copy.imports.direction.choose}</option>
    {#each words as word (word)}
      <option value={word}>{word}</option>
    {/each}
  </select>
{/snippet}

<div class="column">
  {#if words.length === 2 && outWord !== undefined && inWord !== null && inWord !== undefined}
    <Field id="import-out" label={copy.imports.direction.out}>
      {#snippet note()}{copy.imports.direction.rest(inWord)}{/snippet}
      {#snippet children(describedby)}{@render outChoices(describedby)}{/snippet}
    </Field>
  {:else}
    <Field id="import-out" label={copy.imports.direction.out}>
      {#snippet children(describedby)}{@render outChoices(describedby)}{/snippet}
    </Field>
  {/if}
</div>

{#if words.length > 2}
  <div class="column">
    <Field id="import-in" label={copy.imports.direction.in}>
      {#snippet children(describedby)}
        <select
          id="import-in"
          name="in-word"
          aria-describedby={describedby}
          value={inWord ?? ''}
          onchange={choseIn}
        >
          <option value="" disabled>{copy.imports.direction.choose}</option>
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
