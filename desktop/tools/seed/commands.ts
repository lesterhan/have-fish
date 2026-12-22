// What the command line does, as functions the tests can call too.

import { renderGuide, renderTags } from './guide'
import { type Built, PROFILES, type Profile } from './profiles'
import {
  hasLedger,
  open,
  prepare,
  readSeeded,
  removeApp,
  removeLedger,
  runningApp,
  type Seeded,
  type Where,
  write,
  writeNotes,
  writeStatements,
} from './sandbox'

export type SeedOptions = {
  seed: string
  today: string
  /** The real time now; tests pin it. */
  nowMs?: number
  progress?: (done: number) => void
}

export type Report = {
  transactions: number
  accounts: number
  changes: number
  ms: number
  /** Whether the seed wrote files of its own beside the ledger. */
  files: boolean
}

export function profileNamed(name: string) {
  const profile = PROFILES[name]
  if (!profile) {
    throw new Error(`no profile called ${name}: try ${Object.keys(PROFILES).join(', ')}`)
  }
  return profile
}

/** Whether `try` seeds before it opens the app: a fresh profile always does. */
export function seedsFirst(profile: Profile, asked: { fresh: boolean; seeded: boolean }): boolean {
  return profile.fresh || asked.fresh || !asked.seeded
}

/** Whether the words after `seed` or `try` ask for the help: none, `help`, `--help` or `-h`. */
export function asksHelp(argv: readonly string[]): boolean {
  return argv.length === 0 || argv[0] === 'help' || argv.includes('--help') || argv.includes('-h')
}

export function refuseIfOpen(where: Where) {
  const pid = runningApp(where)
  if (pid !== null) throw new Error(`the app (pid ${pid}) has this ledger open: quit it first`)
}

/** A new ledger for `name` in `where`, replacing any ledger there but the real one. */
export function seedInto(where: Where, name: string, options: SeedOptions): Report {
  const t = Date.now()
  const profile = profileNamed(name)
  refuseIfOpen(where)
  if (where.real && hasLedger(where)) {
    throw new Error('there is already a ledger in the real folder: move it away first')
  }
  // A fresh profile starts as a first start would; the real folder's settings are never touched.
  if (profile.fresh && !where.real) removeApp(where)
  prepare(where)
  removeLedger(where)
  const nowMs = options.nowMs ?? Date.now()
  const seeded = { profile: name, seed: options.seed, today: options.today }

  if (!profile.ledger) {
    writeNotes(
      where,
      { ...seeded, start: options.today },
      `# The ${name} ledger\n\n${profile.about}\n`,
      '{}\n',
    )
    return { transactions: 0, accounts: 0, changes: 0, ms: Date.now() - t, files: false }
  }
  const ledger = open(where, nowMs)
  try {
    const built = profile.build({ ...seeded, deviceId: ledger.meta.deviceId, nowMs })
    if (built === null) throw new Error(`${name} built nothing`)
    const wrote = write(ledger, built.book, '', options.progress)
    const files = finishNotes(where, { ...seeded, start: built.start }, built, profile.about)
    return { ...wrote, ms: Date.now() - t, files }
  } finally {
    ledger.close()
  }
}

/** Carries a seeded ledger forward to `today`, writing only what's dated after its last day. */
export function topUp(where: Where, options: Omit<SeedOptions, 'seed'>): Report & { from: string } {
  const t = Date.now()
  const seeded = readSeeded(where)
  if (seeded === null || !hasLedger(where))
    throw new Error('nothing seeded here yet: seed it first')
  const profile = profileNamed(seeded.profile)
  if (!profile.grows) throw new Error(`${seeded.profile} has no days to add: seed it again instead`)
  refuseIfOpen(where)
  const none = { transactions: 0, accounts: 0, changes: 0, ms: 0, files: false, from: seeded.today }
  if (options.today <= seeded.today) return none

  const nowMs = options.nowMs ?? Date.now()
  const ledger = open(where, nowMs)
  try {
    const built = profile.build(
      { seed: seeded.seed, today: options.today, deviceId: ledger.meta.deviceId, nowMs },
      seeded.start,
    )
    if (built === null) return none
    const wrote = write(ledger, built.book, seeded.today, options.progress)
    const files = finishNotes(where, { ...seeded, today: options.today }, built, profile.about)
    return { ...wrote, ms: Date.now() - t, files, from: seeded.today }
  } finally {
    ledger.close()
  }
}

function finishNotes(
  where: Where,
  seeded: Seeded,
  built: Exclude<Built, null>,
  about: string,
): boolean {
  const { book } = built
  if (built.notes !== undefined) {
    writeStatements(where, built.notes.files)
    writeNotes(where, seeded, built.notes.guide, renderTags(book))
    return true
  }
  const guide = renderGuide(book, {
    profile: seeded.profile,
    about,
    seed: seeded.seed,
    start: seeded.start,
    today: seeded.today,
  })
  writeNotes(where, seeded, guide, renderTags(book))
  return false
}
