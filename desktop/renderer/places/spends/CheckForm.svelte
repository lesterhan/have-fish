<script lang="ts">
  // The form that opens under the Ledger's header to check a balance against a statement.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import { todayIn, understood } from '../../format'
  import { spendWordsFor } from '../../ledger/refusals'
  import Day from '../../parts/Day.svelte'
  import Field from '../../parts/Field.svelte'
  import Button from '../../parts/Button.svelte'
  import { showToast } from '../../parts/toast'
  import { checkFieldOf, checkInputOf, checkToastOf, type Opener } from './checkForm'

  type Props = {
    /** The accounts to check, by name: the store's. */
    accounts: ListedAccount[]
    /** After a save: the fields' own undo has nothing left to take back. */
    forgetTyping: () => void
    /** A check was written on `date`; the list goes to its day. */
    onchecked: (date: string) => void
    /** Closed from inside: the opener takes the cursor back. */
    onclose: (from: Opener) => void
  }
  let { accounts, forgetTyping, onchecked, onclose }: Props = $props()

  type Refusal = { field: 'account' | 'day' | 'amount'; words: string }

  let opened = $state<{ from: Opener } | null>(null)
  let fields = $state({ accountId: '', day: '', amount: '' })
  let saving = $state(false)
  let error = $state<Refusal | null>(null)
  let accountInput = $state<HTMLSelectElement>()

  /** Opens afresh on the first account, with nothing typed and no refusal. */
  export async function open(from: Opener) {
    opened = { from }
    fields = { accountId: accounts[0]?.id ?? '', day: '', amount: '' }
    saving = false
    error = null
    await tick()
    accountInput?.focus()
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    const checked = checkInputOf(fields, todayIn())
    if (!checked.ok) {
      error = { field: checked.field, words: checked.words }
      return
    }
    saving = true
    const answer = await window.haveFish.invoke('balanceCheck.write', checked.input)
    saving = false
    if (!answer.ok) {
      error = { field: checkFieldOf(answer), words: spendWordsFor(answer) }
      return
    }
    forgetTyping()
    showToast(checkToastOf(answer.value, todayIn()))
    close()
    onchecked(answer.value.date)
  }

  function close() {
    const from = opened?.from ?? 'action'
    opened = null
    onclose(from)
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    close()
  }
</script>

{#if opened !== null}
  <!-- Escape bubbles up from the fields inside; the form itself never takes focus. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    class="check"
    aria-label={copy.spends.check.label}
    onsubmit={submit}
    {onkeydown}
    novalidate
  >
    <Field
      id="check-account"
      label={copy.spends.check.account}
      error={error?.field === 'account' ? error.words : null}
    >
      {#snippet children(describedby)}
        <select
          bind:this={accountInput}
          bind:value={fields.accountId}
          id="check-account"
          name="account"
          aria-invalid={error?.field === 'account'}
          aria-describedby={describedby}
        >
          {#each accounts as account (account.id)}
            <option value={account.id}>{account.name}</option>
          {/each}
        </select>
      {/snippet}
    </Field>

    <Field
      id="check-day"
      label={copy.spends.check.day}
      error={error?.field === 'day' ? error.words : null}
    >
      {#snippet note()}
        {@const dayShown = understood(fields.day)}
        {#if dayShown}<Day date={dayShown} />{/if}
      {/snippet}
      {#snippet children(describedby)}
        <input
          id="check-day"
          name="day"
          bind:value={fields.day}
          placeholder={copy.spends.check.today}
          aria-invalid={error?.field === 'day'}
          aria-describedby={describedby}
        />
      {/snippet}
    </Field>

    <Field
      id="check-amount"
      label={copy.spends.check.amount}
      figures
      error={error?.field === 'amount' ? error.words : null}
    >
      {#snippet note()}{copy.spends.check.owes}{/snippet}
      {#snippet children(describedby)}
        <input
          id="check-amount"
          name="amount"
          bind:value={fields.amount}
          aria-invalid={error?.field === 'amount'}
          aria-describedby={describedby}
        />
      {/snippet}
    </Field>

    <div class="buttons">
      <Button type="submit" variant="primary" aria-disabled={saving}>{copy.spends.check.save}</Button>
      <Button onclick={close}>{copy.spends.check.cancel}</Button>
    </div>
  </form>
{/if}

<style>
  .check {
    display: grid;
    grid-template-columns: auto auto auto auto;
    align-items: end;
    gap: var(--space-3);
  }

  .buttons {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* NARROW in narrow.ts. */
  @media (max-width: 44rem) {
    .check {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
