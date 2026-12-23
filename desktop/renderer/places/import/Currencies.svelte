<script lang="ts">
  // Which account the rows of each other currency go to, one line a currency.
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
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
</script>

<section class="to" aria-label={copy.imports.to.label}>
  <p class="heading">{copy.imports.to.label}</p>
  <ul>
    {#each currencies as code (code)}
      {@const id = `import-to-${code.toLowerCase()}`}
      <li>
        <label for={id}>{copy.imports.to.row(code)}</label>
        <select
          {id}
          name={`to-${code}`}
          value={mapping.to?.[code] ?? ''}
          onchange={(event) =>
            onmapping(pickTo(mapping, accounts, code, event.currentTarget.value))}
        >
          <option value="">{copy.imports.to.none}</option>
          {#each accounts.filter((one) => one.currency === code) as account (account.id)}
            <option value={account.id}>{account.name}</option>
          {/each}
        </select>
      </li>
    {/each}
  </ul>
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

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: var(--space-2);
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
</style>
