<script lang="ts">
  // Ctrl+K: every action the window carries out, under its heading, each with its keys, found by
  // the letters typed in order. Opaque over the window, which it blurs and dims. Enter runs the
  // one highlighted; Esc, or a click outside, closes it. The rules are in `palette.ts`. A modal
  // `<dialog>`: the browser keeps the cursor inside and the window behind inert.
  import { onMount } from 'svelte'
  import { copy } from '../../copy'
  import type { KeyedActionId, WindowActionId } from '../../shared/actions'
  import { type PaletteItem, type Shown, shownFor } from './palette'
  import Band from '../parts/Band.svelte'
  import Empty from '../parts/Empty.svelte'
  import Keys from '../parts/Keys.svelte'
  import Listbox from '../parts/Listbox.svelte'

  type Props = {
    items: readonly PaletteItem[]
    onrun: (id: WindowActionId) => void
    onclose: () => void
  }
  let { items, onrun, onclose }: Props = $props()

  const words = copy.palette
  let input = $state<HTMLInputElement>()
  let dialog = $state<HTMLDialogElement>()
  let listbox: ReturnType<typeof Listbox<Shown>> | undefined = $state()
  let typed = $state('')
  let active = $state<string | null>(null)

  const shown = $derived(shownFor(items, typed))
  /** The headings over what shows, in order, and how many actions each has. */
  const headings = $derived(
    shown.reduce<{ heading: PaletteItem['heading']; count: number }[]>((all, { item }) => {
      const last = all.at(-1)
      if (last?.heading === item.heading) last.count++
      else all.push({ heading: item.heading, count: 1 })
      return all
    }, []),
  )

  // The first action is highlighted until the arrows move: Enter runs it.
  $effect(() => {
    const ids = shown.map((s) => s.item.id as string)
    if (active === null || !ids.includes(active)) active = ids[0] ?? null
  })

  onMount(() => {
    dialog?.showModal()
    input?.focus()
  })

  function run() {
    const chosen = shown.find((s) => s.item.id === active)
    if (chosen !== undefined) onrun(chosen.item.id)
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      listbox?.press(event)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      run()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onclose()
    }
  }

  /** A press on the backdrop: on the dialog itself, outside its box. */
  function outside(event: MouseEvent) {
    if (event.target !== dialog || dialog === undefined) return false
    const box = dialog.getBoundingClientRect()
    const { clientX: x, clientY: y } = event
    return x < box.left || x > box.right || y < box.top || y > box.bottom
  }

  /** Its letters, each typed one marked. */
  const lettersOf = (label: string, marked: readonly number[]) =>
    [...label].map((letter, i) => ({ letter, marked: marked.includes(i) }))
</script>

<!-- The keys are the input's. A press on the backdrop lands on the dialog itself, and closes it;
     one anywhere else but the input leaves the cursor where it is. -->
<dialog
  bind:this={dialog}
  class="panel"
  data-glass
  aria-label={words.label}
  onmousedown={(e) => {
    if (e.target === input) return
    // Not the press's own focus change: the cursor stays in the input, or goes back where it was.
    e.preventDefault()
    if (outside(e)) onclose()
  }}
  oncancel={(e) => {
    // A close the browser asks for (Esc with the cursor off the input): the window closes it.
    e.preventDefault()
    onclose()
  }}
>
  <div class="field">
    <span class="prompt" aria-hidden="true">›</span>
    <input
      bind:this={input}
      bind:value={typed}
      name="palette"
      role="combobox"
      aria-label={words.label}
      aria-autocomplete="list"
      aria-expanded={shown.length > 0}
      aria-controls="palette-option-list"
      autocomplete="off"
      spellcheck="false"
      maxlength="100"
      {onkeydown}
      onblur={(e) => {
        // Clicked away to something else in the window: it closes, as a menu does.
        if (!(e.relatedTarget instanceof Node && e.currentTarget.closest('.panel')?.contains(e.relatedTarget)))
          onclose()
      }}
    />
    <span class="esc"><Keys key={words.esc} /> {words.close}</span>
  </div>
  <div class="options" hidden={shown.length === 0}>
    <Listbox
      bind:this={listbox}
      items={shown}
      idOf={(s) => s.item.id}
      {active}
      label={words.list}
      idPrefix="palette-option"
      columns="minmax(0, 1fr) auto"
      groups={headings.map((h) => h.count)}
      owner={input}
      wrap
      onactive={(id) => (active = id)}
      onpick={(id) => {
        active = id
        run()
      }}
    >
      {#snippet band(g)}
        {@const group = headings[g]}
        {#if group}<Band>{words.headings[group.heading]}</Band>{/if}
      {/snippet}
      {#snippet row(s)}
        <span
          >{#each lettersOf(s.item.label, s.marked) as { letter, marked }, i (i)}{#if marked}<mark
                >{letter}</mark
              >{:else}{letter}{/if}{/each}</span
        >
        <span>{#if s.item.keyed}<Keys action={s.item.id as KeyedActionId} />{/if}</span>
      {/snippet}
    </Listbox>
  </div>
  {#if shown.length === 0}<div class="none"><Empty>{words.none}</Empty></div>{/if}
</dialog>

<style>
  /* The window stays as it is behind the palette: the panel is the glass. */
  .panel::backdrop {
    background: none;
  }

  .panel[open] {
    display: grid;
  }

  .panel {
    grid-template-rows: auto minmax(0, 1fr);
    inline-size: min(100% - 2 * var(--space-4), 35rem);
    max-inline-size: none;
    max-block-size: 70vh;
    margin: 12vh auto 0;
    padding: 0;
    color: inherit;
    border: var(--border-width) solid var(--color-glass-edge);
    border-radius: var(--radius-card);
    background: var(--color-glass);
    backdrop-filter: var(--glass-filter);
    box-shadow: var(--shadow-palette);
    overflow: hidden;
    animation: open var(--duration-open) var(--ease-out);
  }

  /* The light glinting off glass's top edge: brightest at the middle, gone by the corners. */
  .panel::before {
    content: '';
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    block-size: 1px;
    background: linear-gradient(to right, transparent, var(--color-glass-shine), transparent);
    pointer-events: none;
  }

  @keyframes open {
    from {
      opacity: 0;
      scale: 0.98;
    }
  }

  .field {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-block-end: var(--border-width) solid var(--color-rule);
    font-size: var(--text-sentence);
  }

  .prompt,
  .esc {
    color: var(--color-muted);
  }

  .esc {
    font-size: var(--text-small);
    white-space: nowrap;
  }

  input {
    flex: 1;
    min-width: 0;
    font: inherit;
    border: none;
    outline: none;
    color: inherit;
    background: transparent;
  }

  .options {
    display: grid;
    min-height: 0;
  }

  .options[hidden] {
    display: none;
  }

  .none {
    padding-inline: var(--space-4);
  }

  mark {
    font-weight: var(--weight-label);
    color: var(--color-accent);
    background: none;
  }
</style>
