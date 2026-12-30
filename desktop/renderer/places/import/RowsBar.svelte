<script lang="ts">
  // The bar above the rows: the accounts written into, or set up as last time, and Change setup.
  import { copy } from '../../../copy'
  import Button from '../../parts/Button.svelte'

  type Props = {
    /** Which screen Statement shows: the bar reads as last time only on the kept screen. */
    screen: 'setup' | 'rows' | 'kept'
    names: readonly string[]
    preview: {
      suggested: readonly { currency: string; name: string }[]
      own: readonly string[]
    } | null
    onsetup: (id: string) => void
  }
  let { screen, names, preview, onsetup }: Props = $props()

  const lineOf = (accounts: readonly string[]) =>
    screen === 'kept'
      ? copy.imports.kept.into(copy.imports.accounts(accounts))
      : copy.imports.rows.into(copy.imports.accounts(accounts))
  const bar = $derived(
    preview === null || preview.suggested.length === 0
      ? lineOf(names)
      : `${lineOf(preview.own)}. ${copy.imports.rows.suggested(preview.suggested)}`,
  )
</script>

<div class="bar">
  <p>{bar}</p>
  <Button data-swap onclick={() => onsetup('import-account')}>
    {copy.imports.rows.change}
  </Button>
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .bar p {
    margin: 0;
  }
</style>
