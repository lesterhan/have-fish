// Test-only: retries a timed piece of work, so a test fails when the work is slow, not the runner.

export const TRIES = 3

export function timedUnder(
  boundMs: number,
  once: (attempt: number) => number,
  tries = TRIES,
): number {
  const times: number[] = []
  for (let attempt = 0; attempt < tries; attempt++) {
    const time = once(attempt)
    if (time < boundMs) return time
    times.push(time)
  }
  const measured = times.map((time) => time.toFixed(1)).join(', ')
  throw new Error(`took ${measured} ms against a bound of ${boundMs} ms`)
}
