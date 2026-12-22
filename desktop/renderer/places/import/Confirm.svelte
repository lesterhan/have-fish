<script lang="ts">
  // The one press that writes the statement's rows, held while main answers.
  import type { Mapping } from '@have-fish/core/statement'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'

  type Props = {
    file: string
    bytes: Uint8Array<ArrayBuffer>
    account: ListedAccount
    mapping: Mapping
    ondone: (words: string, bytes: Uint8Array<ArrayBuffer>) => void
    onrefused: (words: string) => void
  }
  let { file, bytes, account, mapping, ondone, onrefused }: Props = $props()
  let sending = $state(false)

  async function write(): Promise<void> {
    if (sending) return
    sending = true
    const sentFile = file
    const sentBytes = bytes
    const accountId = account.id
    const accountName = account.name
    const sentMapping = mapping
    const done = ondone
    const refused = onrefused
    const answer = await window.haveFish.invoke('import.write', {
      file: sentFile,
      bytes: sentBytes,
      accountId,
      mapping: sentMapping,
    })
    sending = false
    if (!answer.ok) {
      refused(wordsFor(answer))
      return
    }
    done(copy.imports.written(sentFile, accountName, answer.value), sentBytes)
  }
</script>

<Button variant="primary" aria-disabled={sending} onclick={write}>
  {copy.imports.confirm(account.name)}
</Button>
