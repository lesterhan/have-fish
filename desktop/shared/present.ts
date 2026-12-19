// A read the types can't prove is there, checked where it's made instead of cast away.

/** `value`, unless it's undefined: then an Error naming `what`. A 0, '' or null is still there. */
export function present<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} is missing`)
  return value
}
