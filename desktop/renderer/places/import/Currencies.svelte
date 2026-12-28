<script lang="ts">
  // Which account the rows of each other currency go to, a picker a currency, side by side.
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import Field from '../../parts/Field.svelte'
  import Keys from '../../parts/Keys.svelte'
  import { pickTo } from './currencies'
  import type { Draft } from './importing'

  type Props = {
    accounts: readonly ListedAccount[]
    /** The rows' currencies other than Into's, as first met. */
    currencies: readonly string[]
    mapping: Draft
    onmapping: (next: Draft) => void
  }
  let { accounts, currencies, mapping, onmapping }: Props = $props()
  let list: HTMLDivElement | undefined

  /** Puts the cursor on the picker with that id. */
  export function focus(id: string): void {
    list?.querySelector<HTMLSelectElement>(`#${id}`)?.focus()
  }
</script>

<section class="to" aria-label={copy.imports.to.label}>
  <div class="list" bind:this={list}>
    {#each currencies as code (code)}
      {@const id = `import-to-${code.toLowerCase()}`}
      {@const holding = accounts.filter((one) => one.currency === code)}
      {@const isSuggested =
        mapping.suggested?.[code] !== undefined && mapping.suggested[code] === mapping.to?.[code]}
      {#snippet note()}{copy.imports.to.noAccount(code)}{' '}<Keys action="addAccount" />{copy.imports
          .to.picksStay}{/snippet}
      {#snippet suggested()}{copy.imports.to.suggested(code)}{/snippet}
      <Field
        id={id}
        label={copy.imports.to.row(code)}
        note={holding.length === 0 ? note : isSuggested ? suggested : undefined}
      >
        {#snippet children(describedby)}
          <select
            {id}
            name={`to-${code}`}
            aria-describedby={describedby}
            value={mapping.to?.[code] ?? ''}
            onchange={(event) =>
              onmapping(pickTo(mapping, accounts, code, event.currentTarget.value))}
          >
            <option value="" disabled>{copy.imports.account.choose}</option>
            {#each holding as account (account.id)}
              <option value={account.id}>{account.name}</option>
            {/each}
          </select>
        {/snippet}
      </Field>
    {/each}
  </div>
</section>

<style>
  .to {
    display: grid;
    gap: var(--space-2);
  }

  .list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    align-items: start;
    gap: var(--space-3);
  }
</style>
