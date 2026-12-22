<script lang="ts">
  // Where the ledger's file is, and a button that saves a dated copy of it where I choose.
  import { copy } from '../../../copy'
  import { wordsFor } from '../../ledger/refusals'
  import Button from '../../parts/Button.svelte'
  import Field from '../../parts/Field.svelte'
  import { showToast } from '../../parts/toast'

  /** The file's whole path, as main opened it; empty until main answers. */
  let path = $state('')
  /** Why the last backup was refused, until the next one answers. */
  let error = $state<string | null>(null)
  /** A backup is under way: the button does nothing until it answers. */
  let busy = $state(false)

  // Asked once: the file stays where it is while the app runs.
  $effect(() => {
    void ask()
  })

  async function ask(): Promise<void> {
    const asked = await window.haveFish.invoke('file.where', {})
    if (asked.ok) path = asked.value.path
  }

  async function backUp(): Promise<void> {
    if (busy) return
    busy = true
    const asked = await window.haveFish.invoke('file.backUp', {})
    busy = false
    if (!asked.ok) {
      error = wordsFor(asked)
      return
    }
    error = null
    if (asked.value.path !== null) showToast(copy.settings.backedUp(asked.value.path))
  }
</script>

<Field id="settings-file" label={copy.settings.file} {error}>
  {#snippet note()}{copy.settings.fileNote}{/snippet}
  {#snippet children(describedby)}
    <output id="settings-file" aria-describedby={describedby}>{path}</output>
  {/snippet}
</Field>
<Button aria-disabled={busy} onclick={backUp}>{copy.settings.backUp}</Button>

<style>
  output {
    overflow-wrap: anywhere;
  }
</style>
