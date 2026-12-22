// The shared fixtures the seed tests use: a temp sandbox, and a fixed seed, day and time.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onTestFinished } from 'vitest'
import { sandbox, type Where } from './sandbox'

export const TODAY = '2026-11-08'
export const NOW = Date.UTC(2026, 10, 9, 3)
export const at = { seed: '1', today: TODAY, nowMs: NOW }

/** A sandbox under a temp folder, deleted when the test finishes. */
export function aSandbox(profile = 'year'): Where {
  const base = mkdtempSync(join(tmpdir(), 'havefish-seed-'))
  onTestFinished(() => rmSync(base, { recursive: true, force: true }))
  return sandbox(profile, base)
}
