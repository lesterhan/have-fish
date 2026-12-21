// Asks GitHub for a newer version once at launch, and installs it only when I say so.

import type { MessageBoxOptions } from 'electron'
import type { AppUpdater, UpdateInfo } from 'electron-updater'
import { copy } from '../copy'

/** A newer release, with what changed already as plain text. */
export type Offer = { version: string; notes: string }

/** What the update rules ask of the updater, so a test can pass a fake. */
export type Updater = {
  check(): Promise<Offer | null>
  download(): Promise<void>
  install(): void
}

/** What updaterOver reads of electron-updater's AppUpdater. */
export type UpdaterLike = Pick<
  AppUpdater,
  | 'autoDownload'
  | 'autoInstallOnAppQuit'
  | 'checkForUpdates'
  | 'downloadUpdate'
  | 'quitAndInstall'
  | 'on'
>

/** How many lines of release notes the offer shows before cutting it short. */
const NOTES_LINES = 15

/** Runs the one check at launch, and offers the release only when there is a newer one. */
export async function updateAtLaunch({
  on,
  packaged,
  appImage,
  load,
  ask,
  downloading,
  failed,
  log,
}: {
  on: boolean
  packaged: boolean
  appImage: string | undefined
  load(): Promise<Updater>
  ask(offer: Offer): Promise<'update' | 'later'>
  downloading(version: string): void
  failed(): void
  log: { error(message: string, error: unknown): void }
}): Promise<void> {
  if (!on || !packaged || !appImage) return
  try {
    const updater = await load()
    const offer = await updater.check()
    if (offer === null) return
    if ((await ask(offer)) !== 'update') return
    downloading(offer.version)
    try {
      await updater.download()
    } catch {
      failed()
      return
    }
    updater.install()
  } catch (e) {
    log.error('the update check failed', e)
  }
}

/** Puts electron-updater's auto-download and auto-install off, and wraps it as an Updater. */
export function updaterOver(au: UpdaterLike): Updater {
  au.autoDownload = false
  au.autoInstallOnAppQuit = false
  au.on('error', () => {})
  return {
    async check() {
      const found = await au.checkForUpdates()
      if (found?.isUpdateAvailable === true) {
        return {
          version: found.updateInfo.version,
          notes: notesText(found.updateInfo.releaseNotes),
        }
      }
      return null
    },
    async download() {
      await au.downloadUpdate()
    },
    install() {
      au.quitAndInstall(true, true)
    },
  }
}

/** The native message box offering a newer release, its notes below it and Later to cancel. */
export function offerDialog(offer: Offer): MessageBoxOptions {
  return {
    type: 'info',
    title: copy.updates.title,
    message: copy.updates.offer(offer.version),
    detail: offer.notes === '' ? copy.updates.noNotes : offer.notes,
    buttons: [copy.updates.update, copy.updates.later],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  }
}

/** Release notes as plain text: GitHub sends HTML, and the dialog shows text, never markup. */
export function notesText(notes: UpdateInfo['releaseNotes']): string {
  if (notes == null) return ''
  if (typeof notes === 'string') return plainNotes(notes)
  return notes
    .map((entry) => (entry.note === null ? '' : plainNotes(entry.note)))
    .filter((text) => text !== '')
    .join('\n\n')
}

/** HTML release notes as lines: tags dropped, entities decoded, list items as "- " lines. */
function plainNotes(html: string): string {
  const text = html
    .replace(/<li(?:\s[^>]*)?>/gi, '\n- ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|ul|ol|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  const lines = decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line !== '')
  if (lines.length > NOTES_LINES) {
    return [...lines.slice(0, NOTES_LINES), '…'].join('\n')
  }
  return lines.join('\n')
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** Decodes the character entities GitHub puts in release notes. */
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
}
