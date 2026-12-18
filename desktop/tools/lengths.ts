// A guard on each source and test file's lines (AGENTS.md, "A file holds one topic").
// `lengths.test.ts` runs it over `core/src` and `desktop/`.

import { grownIn } from './components'

/** What a file is held to by its kind: an e2e file, a unit test, or any other source. */
export type Kind = 'source' | 'test' | 'e2e'

/** What a file not in `HELD_LINES` is held to, by its kind. A count at the limit passes. */
export const LINE_LIMITS: Record<Kind, number> = { source: 400, test: 1000, e2e: 1500 }

/** Each file over its limit, by its path from the repository's root, at the lines it has. */
export const HELD_LINES: Record<string, number> = {
  'core/src/pool.test.ts': 1706,
  'core/src/pool.ts': 623,
  'desktop/e2e/app.ts': 761,
  'desktop/main/features/accounts/accounts.test.ts': 1221,
  'desktop/main/features/accounts/accounts.ts': 447,
  'desktop/main/features/rates/rates.test.ts': 1851,
  'desktop/main/features/reports/reports.test.ts': 1889,
  'desktop/main/features/spends/spends.test.ts': 2844,
  'desktop/main/features/spends/spends.ts': 407,
  'desktop/renderer/ledger/Composer.svelte': 680,
  'desktop/renderer/ledger/PathPicker.svelte': 461,
  'desktop/renderer/parts/Listbox.svelte': 404,
  'desktop/scenes/scenes.ts': 426,
  'desktop/sheet/Sheet.svelte': 719,
  'desktop/tools/seed/events.ts': 480,
  'desktop/tools/seed/life.ts': 455,
  'desktop/tools/seed/traveller.ts': 489,
}

/** Its lines as `wc -l` counts them: one per newline. */
export function linesIn(source: string): number {
  return source.split('\n').length - 1
}

/** `.e2e.ts` is an e2e file and `.test.ts` a unit test, wherever it sits; the rest are sources. */
export function kindOf(file: string): Kind {
  if (file.endsWith('.e2e.ts')) return 'e2e'
  if (file.endsWith('.test.ts')) return 'test'
  return 'source'
}

/** One line per problem, each naming its file; none when every file holds. */
export function longIn(counts: Record<string, number>, held: Record<string, number>): string[] {
  const kinds: Kind[] = ['source', 'test', 'e2e']
  const problems: string[] = []
  for (const kind of kinds) {
    const ofKind = (table: Record<string, number>) =>
      Object.fromEntries(
        Object.entries(table)
          .filter(([file]) => kindOf(file) === kind)
          .map(([file, n]) => [file, { lines: n }]),
      )
    problems.push(...grownIn(ofKind(counts), ofKind(held), { lines: LINE_LIMITS[kind] }))
  }
  return problems
}
