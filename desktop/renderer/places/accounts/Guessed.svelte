<script lang="ts">
  // Words on the Currencies tab that a rate can't yet vouch for: wavy in the error's colour, as a
  // guessed figure is (DESIGN.md, "Money and days").
  import type { Snippet } from 'svelte'

  type Props = {
    /** Whether they are a guess: plain words when not. */
    when?: boolean
    children: Snippet
  }
  let { when = true, children }: Props = $props()
</script>

{#if when}<span class="guessed" data-look="guessed">{@render children()}</span>{:else}{@render children()}{/if}

<style>
  .guessed {
    text-decoration: underline wavy var(--color-error);
  }
</style>
