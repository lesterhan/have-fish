<script lang="ts">
  // The one press that writes the statement's rows, held while main answers.
  import type { Mapping } from '@have-fish/core/statement'
  import { copy } from '../../../copy'
  import type { ListedAccount } from '../../../shared/commands'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'

  type Props = {
    file: string
    bytes: Uint8Array
    account: ListedAccount
    mapping: Mapping
    ondone: (words: string) => void
    onrefused: (words: string) => void
  }
  let { file, bytes, account, mapping, ondone, onrefused }: Props = $props()
  let sending = $state(false)

  async function write(): Promise<void> {
    if (sending) return
    sending = true
    // IPC hands main an ArrayBuffer-backed view, though the prop is typed broadly.
    const answer = await window.haveFish.invoke('import.write', {
      file,
      bytes: bytes as Uint8Array<ArrayBuffer>,
      accountId: account.id,
      mapping,
    })
    sending = false
    if (!answer.ok) {
      onrefused(wordsFor(answer))
      return
    }
    ondone(copy.imports.written(file, account.name, answer.value))
  }
</script>

<Button variant="primary" aria-disabled={sending} onclick={write}>
  {copy.imports.confirm(account.name)}
</Button>
