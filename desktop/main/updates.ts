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
  | 'requestHeaders'
  | 'checkForUpdates'
  | 'downloadUpdate'
  | 'quitAndInstall'
  | 'on'
  | 'off'
>

/**
 * Sent in place of the id electron-updater keeps on this computer, so no check says which one
 * it is.
 */
const NO_ID = '00000000-0000-0000-0000-000000000000'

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
  ready,
  failed,
  log,
}: {
  on: boolean
  packaged: boolean
  appImage: string | undefined
  load(): Promise<Updater>
  ask(offer: Offer): Promise<'update' | 'later'>
  downloading(version: string): void
  /** Asks, once the download is in, whether to restart onto it now; Later installs nothing. */
  ready(version: string): Promise<'restart' | 'later'>
  failed(step: 'download' | 'install'): void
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
      failed('download')
      return
    }
    if ((await ready(offer.version)) === 'later') return
    try {
      updater.install()
    } catch (e) {
      log.error('the update did not install', e)
      failed('install')
    }
  } catch (e) {
    log.error('the update check failed', e)
  }
}

/** Puts electron-updater's auto-download and auto-install off, and wraps it as an Updater. */
export function updaterOver(au: UpdaterLike): Updater {
  au.autoDownload = false
  au.autoInstallOnAppQuit = false
  au.requestHeaders = { 'x-user-staging-id': NO_ID }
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
      let failure: unknown
      const capture = (error: unknown) => {
        failure = error
      }
      au.on('error', capture)
      try {
        au.quitAndInstall(true, true)
      } finally {
        au.off('error', capture)
      }
      if (failure !== undefined) throw failure
    },
  }
}

/** The offer's buttons, Update first: defaultId and cancelId are positions in it. */
const OFFER_BUTTONS = [copy.updates.update, copy.updates.later]

/** The native message box offering a newer release, its notes below it and Later to cancel. */
export function offerDialog(offer: Offer): MessageBoxOptions {
  return {
    type: 'info',
    title: copy.updates.title,
    message: copy.updates.offer(offer.version),
    detail: offer.notes === '' ? copy.updates.noNotes : offer.notes,
    buttons: [...OFFER_BUTTONS],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  }
}

/** What the offer box's answer means: Update is its button's index, anything else Later. */
export function choiceOf(response: number): 'update' | 'later' {
  return response === OFFER_BUTTONS.indexOf(copy.updates.update) ? 'update' : 'later'
}

/** The ready box's buttons, Restart now first: defaultId and cancelId are positions in it. */
const READY_BUTTONS = [copy.updates.restart, copy.updates.later]

/** The box once the download is in: Restart now, or Later to keep it until the next launch. */
export function readyDialog(version: string): MessageBoxOptions {
  return {
    type: 'info',
    title: copy.updates.title,
    message: copy.updates.ready(version),
    detail: copy.updates.readyDetail,
    buttons: [...READY_BUTTONS],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  }
}

/** What the ready box's answer means: Restart is its button's index, anything else Later. */
export function restartOf(response: number): 'restart' | 'later' {
  return response === READY_BUTTONS.indexOf(copy.updates.restart) ? 'restart' : 'later'
}

/** The message box saying a download or an install failed, changing nothing. */
export function failedDialog(step: 'download' | 'install'): MessageBoxOptions {
  return {
    type: 'error',
    title: copy.updates.failed.title,
    message: copy.updates.failed.title,
    detail: copy.updates.failed[step],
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
  return text.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi,
    (whole, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
      if (hex !== undefined || dec !== undefined) {
        const code = hex !== undefined ? parseInt(hex, 16) : Number(dec)
        return code <= 0x10ffff ? String.fromCodePoint(code) : whole
      }
      return ENTITIES[(name ?? '').toLowerCase()] ?? whole
    },
  )
}
