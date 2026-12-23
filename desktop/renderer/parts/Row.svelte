<script lang="ts">
  // One option of a Listbox, and its states (DESIGN.md, "Parts"): at rest; a lighter step under
  // the pointer; selected, a tint, with an accent edge and its keys while its list has focus;
  // landed, lit where it lands; open, lifted with its details under it, while the rest of the
  // list steps back. A row that starts a day carries its band and those of empty days before it.
  // In a tree it is an item of it, at its level and open or closed (#640).
  import { type Snippet, untrack } from 'svelte'
  import { roomForHint, type TreeSpot } from './listbox'

  type Props = {
    /** The element id `aria-activedescendant` names; none while it can't be chosen. */
    id: string | undefined
    /** The item's id, which a click reads. */
    dataId?: string | undefined
    selected?: boolean
    disabled?: boolean
    /** Its page hasn't arrived: an empty row, so the rows below don't move. */
    busy?: boolean
    /** Lit where it lands: the tint and accent edge, or a ring if it lands selected, fading. */
    landed?: boolean
    /** Its landing light has faded. */
    onlanded?: (() => void) | undefined
    setsize: number
    posinset: number
    /** What it says in a tree: its level, where among its siblings, and whether it's open. */
    spot?: TreeSpot | undefined
    columns?: string | undefined
    /** Its whole height in px, its band's included. */
    height: number
    /** The band snippet, and `groups`: the run it carries, an empty day's to its own. */
    band?: Snippet<[number]> | undefined
    groups?: { from: number; to: number } | undefined
    /** Open: the room under it its details take, in px; 0 when it's closed. */
    room?: number
    /** Shown while it's selected and its list has focus: what its keys do. */
    hint?: Snippet | undefined
    children?: Snippet | undefined
  }
  let {
    id,
    dataId,
    selected = false,
    disabled = false,
    busy = false,
    landed = false,
    onlanded,
    setsize,
    posinset,
    spot,
    columns,
    height,
    band,
    groups,
    room = 0,
    hint,
    children,
  }: Props = $props()
  /** Its look as it lands, kept through its light, so a cursor moving on doesn't restart it. */
  const landedAs = $derived(landed ? (untrack(() => selected) ? 'selected' : 'row') : undefined)
</script>

<li
  {id}
  role={spot ? 'treeitem' : 'option'}
  aria-selected={selected}
  aria-disabled={disabled || undefined}
  aria-busy={busy || undefined}
  aria-level={spot?.level}
  aria-expanded={spot?.open}
  aria-setsize={spot?.setsize ?? setsize}
  aria-posinset={spot?.posinset ?? posinset}
  data-id={dataId}
  data-landed={landedAs}
  class:banded={band !== undefined && groups !== undefined}
  class:open={room > 0}
  style:grid-template-columns={columns}
  style:block-size="{height}px"
  style:margin-block-end={room > 0 ? `${room}px` : undefined}
  style:--bands={groups && groups.to - groups.from + 1}
  onanimationend={(event) => {
    if (landed && event.target === event.currentTarget) onlanded?.()
  }}
>
  {#if band && groups !== undefined}
    {#each Array.from({ length: groups.to - groups.from + 1 }, (_, i) => groups.from + i) as g (g)}
      <div class="band">{@render band(g)}</div>
    {/each}
  {/if}
  {@render children?.()}
  {#if hint && selected}<span class="hint" {@attach roomForHint}>{@render hint()}</span>{/if}
</li>

<style>
  li {
    position: relative;
    display: grid;
    align-items: center;
    column-gap: var(--space-3);
    box-sizing: border-box;
    padding-inline: var(--space-2);
    border-block-end: var(--border-width) solid var(--color-rule);
    overflow: hidden;
    cursor: default;
  }

  /* On glass the window's own rows show through, so a row's rule would double them. */
  :global([data-glass]) li {
    border-block-end-color: transparent;
  }

  /* A cell too long for its column ends in an ellipsis. */
  li > :global(*:not(.band, .hint)) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  li.banded {
    grid-template-rows: repeat(var(--bands), var(--band)) 1fr;
  }

  .band {
    grid-column: 1 / -1;
    align-self: stretch;
    margin-inline: calc(-1 * var(--space-2));
  }

  li:hover {
    background: var(--color-band);
  }

  li[aria-selected='true'] {
    background: var(--color-selected);
  }

  /* On glass a band's head is see-through, so the row's fill and edge start under its bands. */
  :global([data-glass]) li.banded:hover {
    background: linear-gradient(var(--color-band), var(--color-band)) 0
      calc(var(--bands) * var(--band)) / 100% 100% no-repeat;
  }

  :global([data-glass]) li.banded[aria-selected='true'] {
    background: linear-gradient(var(--color-selected), var(--color-selected)) 0
      calc(var(--bands) * var(--band)) / 100% 100% no-repeat;
  }

  :global([data-glass] ol:focus) > li.banded[aria-selected='true'] {
    box-shadow: none;
    background:
      linear-gradient(var(--color-accent), var(--color-accent)) 0
        calc(var(--bands) * var(--band)) / 3px 100% no-repeat,
      linear-gradient(var(--color-selected), var(--color-selected)) 0
        calc(var(--bands) * var(--band)) / 100% 100% no-repeat;
  }

  /* A selected row's tint washes out a path tag's own tint, so the tag alone lifts onto the card:
     its letter keeps its root's colour. */
  li[aria-selected='true']:not(.open) :global(:is([data-cell='from'], [data-cell='to']) .tag) {
    background: var(--color-card);
  }

  :global(ol:focus) > li[aria-selected='true'] {
    box-shadow: inset 3px 0 0 var(--color-accent);
  }

  /* Open: the row is the top of a tile with its details, inset and lifted (DESIGN.md, "Card"). */
  li.open {
    isolation: isolate;
    /* No rule, so the tile reaches the card: `overflow: hidden` clips at the padding box. */
    border-block-end: none;
  }

  li.open,
  li.open:hover,
  :global(ol:focus) > li.open[aria-selected='true'] {
    background: none;
    box-shadow: none;
  }

  li.open::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: var(--space-1) 0 0;
    border-radius: var(--radius-card) var(--radius-card) 0 0;
    background: var(--color-selected);
    box-shadow: var(--ring-lift-head);
  }

  li.open.banded::before {
    inset-block-start: calc(var(--bands) * var(--band) + var(--space-1));
  }

  /* The cells, centred in the tile rather than the row it starts a space below the top of. */
  li.open > :global(*:not(.band)) {
    translate: 0 calc(var(--space-1) / 2);
  }

  /* The rest of the list, while a row is open: not for reading, and reaching for it closes it. */
  :global([data-opened] > ol) > li:not(.open) {
    filter: var(--step-back);
  }

  li[aria-disabled='true'] {
    color: var(--color-muted);
  }

  li[data-landed] {
    animation: land var(--duration-land) var(--ease-out);
  }

  @keyframes land {
    from {
      background: var(--color-selected);
      box-shadow: inset 3px 0 0 var(--color-accent);
    }
  }

  /* Selected as it lands, a row has land's tint already, so its light is a ring round it. */
  li[data-landed='selected'] {
    animation-name: land-selected;
  }

  @keyframes land-selected {
    from {
      box-shadow: inset 0 0 0 2px var(--color-accent);
    }
  }

  .hint {
    position: absolute;
    inset-inline-end: var(--space-2);
    inset-block-end: 0;
    block-size: var(--row);
    display: none;
    align-items: center;
    gap: var(--space-1);
    padding-inline-start: var(--space-2);
    font-size: var(--text-small);
    color: var(--color-muted);
    background: var(--color-selected);
  }

  :global(ol:focus) > li > .hint {
    display: flex;
  }

  /* While its hint shows, the last cell ends where the hint starts, so its text is cut short
     rather than run under it. */
  li > :global(:has(+ .hint)) {
    padding-inline-end: var(--hint-room, 0);
  }
</style>
