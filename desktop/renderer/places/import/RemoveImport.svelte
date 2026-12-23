<script lang="ts">
  // Removing an import: the button an opened one shows, and the ask when rows were sorted since.
  import { tick } from 'svelte'
  import { copy } from '../../../copy'
  import type { ListedImport } from '../../../shared/commands'
  import Button from '../../parts/Button.svelte'
  import Notice from '../../parts/Notice.svelte'
  import { showToast } from '../../parts/toast'
  import { removeAsked } from './removing'

  type Asking = { item: ListedImport; changed: number; accounts: string[] }
  type Props = {
    opened: ListedImport | null
    onrefused: (words: string) => void
    ondone: (removed: string[] | null) => void
  }
  let { opened, onrefused, ondone }: Props = $props()

  let asking = $state<Asking | null>(null)
  let sending = $state(false)
  let confirm: Button | undefined = $state()

  async function send(item: ListedImport, changed: number): Promise<void> {
    if (sending) return
    sending = true
    try {
      const answer = await removeAsked(window.haveFish, item.id, changed)
      if ('removed' in answer) {
        const { ids, rows, accounts } = answer.removed
        if (accounts.length >= 2) showToast(copy.imports.remove.done(item.file, rows, accounts))
        asking = null
        ondone(ids)
      } else if ('ask' in answer) {
        asking = { item, changed: answer.ask.changed, accounts: answer.ask.accounts }
        await tick()
        confirm?.focus()
      } else {
        asking = null
        onrefused(answer.words)
      }
    } finally {
      sending = false
    }
  }

  /** Asks to remove an import's file, or shows the sorted rows to ask about. */
  export async function ask(item: ListedImport): Promise<void> {
    await send(item, 0)
  }

  function askOpened() {
    if (opened !== null) void ask(opened)
  }

  function confirmAsk() {
    if (asking !== null) void send(asking.item, asking.changed)
  }

  function putAway() {
    asking = null
    ondone(null)
  }

  function keyed(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    putAway()
  }
</script>

{#if opened}
  <Button variant="quiet" danger onclick={askOpened}>{copy.imports.remove.action}</Button>
{/if}

{#if asking}
  {@const asked = asking}
  <!-- svelte-ignore a11y_no_static_element_interactions (Esc puts the ask away) -->
  <div onkeydown={keyed}>
    <Notice
      words={copy.imports.remove.ask(asked.item.file, asked.changed, asked.accounts)}
      ondismiss={putAway}
    >
      {#snippet action()}
        <Button danger bind:this={confirm} onclick={confirmAsk}>
          {copy.imports.remove.confirm(asked.changed)}
        </Button>
      {/snippet}
    </Notice>
  </div>
{/if}
