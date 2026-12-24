<script lang="ts">
  // The form that opens under the Ledger's header to check a balance against a statement, or to
  // change or remove a check it wrote, or make the start meet a failing one.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedAccount, ListedCheck } from '../../../shared/commands'
  import { asTyped, todayIn, understood } from '../../format'
  import { spendWordsFor } from '../../ledger/refusals'
  import Day from '../../parts/Day.svelte'
  import Field from '../../parts/Field.svelte'
  import Button from '../../parts/Button.svelte'
  import { showToast } from '../../parts/toast'
  import { checkFieldOf, checkInputOf, checkToastOf, meetToastOf, type Opener } from './checkForm'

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

  let opened = $state<{ from: Opener; check: ListedCheck | null } | null>(null)
  let fields = $state({ accountId: '', day: '', amount: '' })
  let saving = $state(false)
  let error = $state<Refusal | null>(null)
  let accountInput = $state<HTMLSelectElement>()
  // svelte-ignore non_reactive_update (a bound element, read only when focusing after change)
  let amountInput: HTMLInputElement | undefined

  /** Opens afresh on the first account, with nothing typed and no refusal. */
  export async function open(from: Opener) {
    opened = { from, check: null }
    fields = { accountId: accounts[0]?.id ?? '', day: '', amount: '' }
    saving = false
    error = null
    await tick()
    accountInput?.focus()
  }

  /** Opens on a check to change its amount or remove it. */
  export async function change(check: ListedCheck, from: Opener) {
    opened = { from, check }
    fields = {
      accountId: check.accountId,
      day: check.date,
      amount: asTyped(check.amount, check.currency),
    }
    saving = false
    error = null
    await tick()
    amountInput?.focus()
  }

  /** The check the form is on, for Ctrl+B to move past; null afresh. */
  export function showing(): string | null {
    return opened?.check?.id ?? null
  }

  function refuseWith(field: Refusal['field'], words: string) {
    error = { field, words }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving) return
    const checked = checkInputOf(fields, todayIn(), opened?.check?.currency)
    if (!checked.ok) {
      refuseWith(checked.field, checked.words)
      return
    }
    saving = true
    const answer = await window.haveFish.invoke('balanceCheck.write', checked.input)
    saving = false
    if (!answer.ok) {
      refuseWith(checkFieldOf(answer), spendWordsFor(answer))
      return
    }
    forgetTyping()
    showToast(checkToastOf(answer.value, todayIn()))
    close()
    onchecked(answer.value.date)
  }

  async function remove() {
    const check = opened?.check
    if (saving || !check) return
    saving = true
    const answer = await window.haveFish.invoke('balanceCheck.remove', { id: check.id })
    saving = false
    if (!answer.ok) {
      refuseWith(checkFieldOf(answer), spendWordsFor(answer))
      return
    }
    forgetTyping()
    close()
  }

  async function meet() {
    const check = opened?.check
    if (saving || !check) return
    saving = true
    const answer = await window.haveFish.invoke('balanceCheck.meet', {
      id: check.id,
      amount: check.amount,
      held: check.held,
    })
    saving = false
    if (!answer.ok) {
      refuseWith(checkFieldOf(answer), spendWordsFor(answer))
      return
    }
    forgetTyping()
    if (answer.value.met !== null) showToast(meetToastOf(answer.value.met, todayIn()))
    close()
    onchecked(check.date)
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
          disabled={!!opened?.check}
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
          disabled={!!opened?.check}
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
          bind:this={amountInput}
          bind:value={fields.amount}
          aria-invalid={error?.field === 'amount'}
          aria-describedby={describedby}
        />
      {/snippet}
    </Field>

    <div class="buttons">
      <Button type="submit" variant="primary" aria-disabled={saving}>{copy.spends.check.save}</Button>
      {#if opened.check}<Button onclick={remove} aria-disabled={saving}>{copy.spends.check.remove}</Button>{/if}
      {#if opened.check && opened.check.off !== null}<Button onclick={meet} aria-disabled={saving}>{copy.spends.check.meet}</Button>{/if}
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
