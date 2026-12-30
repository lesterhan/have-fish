<script lang="ts">
  // The question a sort onto another account of mine asks, once for the whole window, when that
  // account's own file holds a row of the same money: a modal dialog until one answer is given.
  import { onMount, tick } from 'svelte'
  import { owes } from '@have-fish/core/account-kind'
  import { copy } from '../../copy'
  import { todayIn } from '../format'
  import Button from '../parts/Button.svelte'
  import type { LedgerStore } from './ledger'
  import {
    type Answer,
    onSameMoney,
    type SameMoneyWords,
    sameMoneyWords,
    standDown,
  } from './sameMoney'

  type Props = {
    /** The ledger's lists: the question names the account from them. */
    ledger: LedgerStore
  }
  let { ledger }: Props = $props()

  // svelte-ignore non_reactive_update (a bound element, used when opening and closing)
  let dialog: HTMLDialogElement | undefined
  // svelte-ignore non_reactive_update (a bound element, focused once when it opens)
  let heading: HTMLHeadingElement | undefined
  let asked = $state<{
    words: SameMoneyWords
    answer: (given: Answer) => void
  } | null>(null)

  onMount(() => {
    // Must hear a key before App's undo does: stopImmediatePropagation stops later listeners.
    window.addEventListener('keydown', standDown, true)
    const stop = onSameMoney((ask, answer) => {
      const account = $ledger.accounts.find((one) => one.id === ask.accountId)
      asked = {
        words: sameMoneyWords(
          ask,
          {
            name: account?.name ?? copy.imports.joins.another,
            owes: account !== undefined && owes(account.kind),
          },
          todayIn(),
        ),
        answer,
      }
      void tick().then(() => {
        dialog?.showModal()
        heading?.focus()
      })
    })
    return () => {
      stop()
      window.removeEventListener('keydown', standDown, true)
    }
  })

  function close(given: Answer) {
    const open = asked
    if (open === null) return
    if (dialog?.open === true) dialog.close()
    asked = null
    open.answer(given)
  }
</script>

{#if asked !== null}
  <dialog
    bind:this={dialog}
    class="same"
    aria-labelledby="same-money-title"
    aria-describedby="same-money-lead"
    oncancel={(event) => {
      event.preventDefault()
      close(undefined)
    }}
  >
    <h2 id="same-money-title" tabindex="-1" bind:this={heading}>{asked.words.title}</h2>
    <p id="same-money-lead">{asked.words.lead}</p>
    <div class="buttons">
      <div class="choices">
        {#each asked.words.choices as choice (choice.id)}
          <Button onclick={() => close(choice.id)}>{choice.label}</Button>
        {/each}
      </div>
      <Button aria-describedby="same-money-twice" onclick={() => close(null)}>
        {asked.words.no}
      </Button>
      <p id="same-money-twice">{asked.words.twice}</p>
      <Button variant="quiet" key={copy.spends.card.esc} onclick={() => close(undefined)}>
        {copy.spends.same.cancel}
      </Button>
    </div>
  </dialog>
{/if}

<style>
  .same {
    inline-size: min(28rem, 100vw - 2 * var(--space-4));
    max-inline-size: none;
    max-block-size: calc(100vh - 2 * var(--space-4));
    box-sizing: border-box;
    padding: var(--space-4);
    overflow: auto;
    color: var(--color-text);
    background: var(--color-background);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-card);
    box-shadow: var(--shadow-pop);
  }

  h2 {
    margin: 0 0 var(--space-2);
    font-size: var(--text-title);
  }

  p {
    margin: 0;
  }

  .buttons {
    display: grid;
    gap: var(--space-2);
    margin-block-start: var(--space-3);
  }

  .choices {
    display: grid;
    gap: var(--space-2);
  }

  .choices :global(button) {
    white-space: normal;
    text-align: start;
  }
</style>
