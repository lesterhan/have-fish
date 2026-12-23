<script lang="ts">
  // The one press that writes the statement's rows, held while main answers; or why not yet.
  import type { Mapping } from '@have-fish/core/statement'
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'

  type Props = {
    file: string
    bytes: Uint8Array<ArrayBuffer>
    account: ListedAccount
    mapping: Mapping
    also: readonly ListedAccount[]
    ondone: (words: string, bytes: Uint8Array<ArrayBuffer>) => void
    onrefused: (words: string) => void
    stop: string | null
    onkeep: () => void
  }
  let { file, bytes, account, mapping, also, ondone, onrefused, stop, onkeep }: Props = $props()
  let sending = $state(false)
  let importButton: Button | undefined = $state()

  function accountNames(): string[] {
    return [account, ...also].map((one) => one.name)
  }

  async function write(): Promise<void> {
    if (sending) return
    sending = true
    const sentFile = file
    const sentBytes = bytes
    const accountId = account.id
    const sentNames = accountNames()
    const sentMapping = mapping
    const byCurrency = also.flatMap((one) =>
      one.currency === null ? [] : [{ currency: one.currency, accountId: one.id }],
    )
    const done = ondone
    const refused = onrefused
    const answer = await window.haveFish.invoke('import.write', {
      file: sentFile,
      bytes: sentBytes,
      accountId,
      mapping: sentMapping,
      ...(byCurrency.length === 0 ? {} : { byCurrency }),
    })
    sending = false
    if (!answer.ok) {
      refused(wordsFor(answer))
      return
    }
    done(copy.imports.written(sentFile, copy.imports.accounts(sentNames), answer.value), sentBytes)
  }

  async function keep(): Promise<void> {
    onkeep()
    await tick()
    importButton?.focus()
  }
</script>

{#if stop === null}
  <Button variant="primary" aria-disabled={sending} onclick={write} bind:this={importButton}>
    {copy.imports.confirm(copy.imports.accounts(accountNames()))}
  </Button>
{:else}
  <div class="stop">
    <p id="import-stop">{stop}</p>
    <Button aria-describedby="import-stop" onclick={keep}>{copy.imports.mixed.keep}</Button>
  </div>
{/if}

<style>
  .stop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .stop p {
    margin: 0;
  }
</style>
