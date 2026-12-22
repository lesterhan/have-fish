// A listbox's rules, without a DOM: which items to draw for where it's scrolled, where a key moves
// the active item, and how far to scroll to show it. Items may differ in height (a day's band is
// shorter than a row), so everything works from each item's top.

import { present } from '../../shared/present'

/** Rows drawn beyond each edge of the view, so a fast scroll doesn't show a gap. */
const OVERSCAN = 6

/** A list the window holds only some of: its length, and the item at an index if it's here. */
export type Paged<T> = {
  count: number
  at: (index: number) => T | undefined
  /** Where the item with this id is, if it's here; else -1. */
  indexOf: (id: string) => number
}

/** What a tree's row says to a screen reader: its level, where it sits, and whether it's open. */
export type TreeSpot = {
  /** 1 at the top. */
  level: number
  setsize: number
  posinset: number
  /** Whether it's open; undefined when nothing is under it. */
  open: boolean | undefined
}

/** Where each item sits: `top(i)` is item i's, `top(count)` the list's whole height. */
export type Layout = { readonly count: number; top(i: number): number; indexAt(y: number): number }

/** Items of these heights, which may differ: a day's band is shorter than a row. */
export function offsetsOf(heights: readonly number[]): Layout {
  const offsets = new Float64Array(heights.length + 1)
  for (let i = 0; i < heights.length; i++)
    offsets[i + 1] = present(offsets[i], 'offsets[i]') + present(heights[i], 'heights[i]')
  const count = heights.length
  const top = (i: number) => present(offsets[i], 'offsets[i]')
  return {
    count,
    top,
    // A binary search, so 50,000 costs 16 steps.
    indexAt(y) {
      let low = 0
      let high = count - 1
      while (low < high) {
        const mid = (low + high + 1) >> 1
        if (top(mid) <= y) low = mid
        else high = mid - 1
      }
      return Math.max(low, 0)
    },
  }
}

/** `count` items of one height, worked out rather than stored: a paged list of any length. */
export function uniformOf(count: number, height: number): Layout {
  return {
    count,
    top: (i) => i * height,
    indexAt: (y) => Math.max(Math.min(Math.floor(y / height), count - 1), 0),
  }
}

/** `layout` with `extra` px more under row `index`: the room an opened row's details take. */
export function withRoom<L extends Layout>(layout: L, index: number, extra: number): L {
  if (index < 0 || index >= layout.count || extra <= 0) return layout
  const below = layout.top(index + 1)
  return {
    ...layout,
    top: (i: number) => layout.top(i) + (i > index ? extra : 0),
    indexAt: (y: number) =>
      y < below ? layout.indexAt(y) : y < below + extra ? index : layout.indexAt(y - extra),
  }
}

/**
 * A layout of rows in groups, each under a band. A group may have no rows: its band rides on the
 * row of the next group below it, above that group's own band.
 */
export type Grouped = Layout & {
  groupAt(row: number): number
  starts(row: number): boolean
  /** For a row that starts a group, the run of groups it carries: an empty day's to its own. */
  carried(row: number): { from: number; to: number } | undefined
  /** The group whose band stays at the top of a view at height `y` of `layout`. */
  stays(layout: Layout, y: number): number
}

/**
 * Rows in groups of `sizes`, each group's first row carrying its band above it: a day and its rows.
 * A group with no rows has its band ride on the next group's first row. Worked out from the
 * groups, so ten years of days costs an array of days, not of rows.
 */
export function groupedOf(sizes: readonly number[], row: number, band: number): Grouped {
  const firsts = new Float64Array(sizes.length + 1)
  for (let g = 0; g < sizes.length; g++)
    firsts[g + 1] = present(firsts[g], 'firsts[g]') + present(sizes[g], 'sizes[g]')
  const groups = sizes.length
  const count = present(firsts[groups], 'firsts[groups]')
  const startOf = (g: number) => present(firsts[g], 'firsts[g]')
  /** The last group whose value from `at` is at or below `x`: a binary search. */
  const lastAtOrBelow = (x: number, at: (g: number) => number) => {
    let low = 0
    let high = groups - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (at(mid) <= x) low = mid
      else high = mid - 1
    }
    return low
  }
  const groupAt = (r: number) => lastAtOrBelow(r, startOf)
  const groupTop = (g: number) => startOf(g) * row + g * band
  const starts = (r: number) => r < count && startOf(groupAt(r)) === r
  /** The first group starting at row `r`, if one does. */
  const firstAt = (r: number) => {
    let low = 0
    let high = groups - 1
    while (low < high) {
      const mid = (low + high) >> 1
      if (startOf(mid) < r) low = mid + 1
      else high = mid
    }
    return startOf(low) === r ? low : undefined
  }
  const carried = (r: number) => {
    if (!starts(r)) return undefined
    const own = groupAt(r)
    return { from: firstAt(r) ?? own, to: own }
  }
  const stays = (layout: Layout, y: number) => {
    const r = layout.indexAt(y)
    const run = carried(r)
    if (run === undefined) return groupAt(r)
    const across = y - layout.top(r)
    if (across < 0 || across >= (run.to - run.from + 1) * band) return groupAt(r)
    return run.from + Math.floor(across / band)
  }
  return {
    count,
    groupAt,
    starts,
    carried,
    stays,
    // The bands above it: those of the groups before the first it carries, or its own when not
    // starting one. A row carrying a run has every band of the run in its own height.
    top: (r) => {
      if (r >= count) return count * row + groups * band
      const own = groupAt(r)
      const from = starts(r) ? (firstAt(r) ?? own) : own + 1
      return r * row + from * band
    },
    indexAt(y) {
      if (count === 0) return 0
      const g = lastAtOrBelow(y, groupTop)
      if (startOf(g) === startOf(g + 1)) return Math.min(startOf(g + 1), count - 1)
      const into = Math.max(Math.floor((y - groupTop(g) - band) / row), 0)
      return Math.min(startOf(g) + into, startOf(g + 1) - 1, count - 1)
    },
  }
}

/** The item at height `y`, clamped to the list. */
export const indexAt = (layout: Layout, y: number): number => layout.indexAt(y)

/**
 * Where to scroll so the item at the top of `before` is at the top of `after`. A new height set
 * before the list has grown is capped at its old one, so the caller scrolls after the re-render.
 */
export function anchored(before: Layout, after: Layout, scrollTop: number): number {
  return after.top(before.indexAt(scrollTop))
}

/** The items to draw, `from` up to but not `to`, for the view at `scrollTop`. */
export function windowOf(
  offsets: Layout,
  scrollTop: number,
  viewport: number,
  overscan = OVERSCAN,
): { from: number; to: number } {
  const n = offsets.count
  if (n === 0) return { from: 0, to: 0 }
  const first = indexAt(offsets, scrollTop)
  const last = indexAt(offsets, scrollTop + Math.max(viewport, 1) - 1)
  return { from: Math.max(first - overscan, 0), to: Math.min(last + 1 + overscan, n) }
}

type Moving = { wrap?: boolean; skip?: (index: number) => boolean }

/**
 * Where `key` moves the active item from `index` (-1 for none); undefined for a key that doesn't
 * move it, or a list with nothing to move to. Page keys move by the view's height.
 */
export function movedTo(
  offsets: Layout,
  index: number,
  key: string,
  viewport: number,
  { wrap = false, skip = () => false }: Moving = {},
): number | undefined {
  const n = offsets.count
  if (n === 0) return undefined
  const from = Math.min(index, n - 1)
  const top = from < 0 ? 0 : offsets.top(from)
  const raw: Record<string, () => [number, 1 | -1]> = {
    ArrowDown: () => [from < 0 ? 0 : wrap && from === n - 1 ? 0 : from + 1, 1],
    ArrowUp: () => [from < 0 ? 0 : wrap && from === 0 ? n - 1 : from - 1, -1],
    PageDown: () => [from < 0 ? 0 : indexAt(offsets, top + viewport), 1],
    PageUp: () => [from < 0 ? 0 : wholeFrom(offsets, top - viewport), -1],
    Home: () => [0, 1],
    End: () => [n - 1, -1],
  }
  const step = raw[key]
  if (step === undefined) return undefined
  const [target, way] = step()
  const clamped = Math.min(Math.max(target, 0), n - 1)
  const found = choosable(clamped, way, n, skip) ?? choosable(clamped, way === 1 ? -1 : 1, n, skip)
  return found ?? (from >= 0 ? from : undefined)
}

/** The first item whose top is at or below `y`. */
function wholeFrom(offsets: Layout, y: number): number {
  if (y <= 0) return 0
  const i = indexAt(offsets, y)
  return offsets.top(i) < y ? i + 1 : i
}

/** The first item from `i` going `way` that can be chosen. */
function choosable(i: number, way: 1 | -1, n: number, skip: (i: number) => boolean) {
  for (let j = i; j >= 0 && j < n; j += way) if (!skip(j)) return j
  return undefined
}

/**
 * Where to scroll so item `index` shows whole, or its top if it's taller than the view: as little
 * as it takes, or not at all. `covered` is
 * what sits over the top of the view, a day's band that stays while rows pass under it.
 */
export function scrolledTo(
  offsets: Layout,
  index: number,
  scrollTop: number,
  viewport: number,
  covered = 0,
): number {
  if (index < 0 || index >= offsets.count) return scrollTop
  const top = offsets.top(index)
  const bottom = offsets.top(index + 1)
  if (top < scrollTop + covered) return Math.max(top - covered, 0)
  // Taller than the view, as a row with its details open can be: its top shows, not its end.
  if (bottom > scrollTop + viewport) return Math.max(Math.min(bottom - viewport, top - covered), 0)
  return scrollTop
}

/**
 * Keeps a row's `--hint-room` at its hint's width, so the last cell ends where the hint starts;
 * 0 while the list is out of focus, which hides the hint.
 */
export function roomForHint(hint: HTMLElement): () => void {
  const row = hint.parentElement
  const watch = new ResizeObserver(() => {
    row?.style.setProperty('--hint-room', `${hint.offsetWidth}px`)
  })
  watch.observe(hint)
  return () => watch.disconnect()
}
