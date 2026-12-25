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

  /** Puts the cursor on the picker with that id, returning whether it is here. */
  export function focus(id: string): boolean {
    const picker = list?.querySelector<HTMLSelectElement>(`#${id}`)
    if (picker == null) return false
    picker.focus()
    return true
  }
</script>

<section class="to" aria-label={copy.imports.to.label}>
  <p class="heading">{copy.imports.to.label}</p>
  <div class="list" bind:this={list}>
    {#each currencies as code (code)}
      {@const id = `import-to-${code.toLowerCase()}`}
      {@const holding = accounts.filter((one) => one.currency === code)}
      {#snippet note()}{copy.imports.to.noAccount(code)}{' '}<Keys action="addAccount" />{copy.imports
          .to.picksStay}{/snippet}
      <Field id={id} label={copy.imports.to.row(code)} note={holding.length === 0 ? note : undefined}>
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

  .heading {
    margin: 0;
    color: var(--color-muted);
  }

  .list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    align-items: start;
    gap: var(--space-3);
  }
</style>
