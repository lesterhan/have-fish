import { EventEmitter } from 'node:events'
import { describe, expect, test, vi } from 'vitest'
import { copy } from '../copy'
import {
  choiceOf,
  failedDialog,
  notesText,
  type Offer,
  offerDialog,
  readyDialog,
  restartOf,
  type Updater,
  type UpdaterLike,
  updateAtLaunch,
  updaterOver,
} from './updates'

type Deps = Parameters<typeof updateAtLaunch>[0]
type CheckAnswer = NonNullable<Awaited<ReturnType<UpdaterLike['checkForUpdates']>>>
type FakeCheck = Pick<CheckAnswer, 'isUpdateAvailable'> & {
  updateInfo: Pick<CheckAnswer['updateInfo'], 'version' | 'releaseNotes'>
}

/** A stand-in updater that records each call it gets in `calls`. */
function fakeUpdater(
  calls: string[] = [],
  options: {
    offer?: Offer | null
    checkError?: Error
    downloadError?: Error
    installError?: Error
  } = {},
) {
  const check = vi.fn(async () => {
    calls.push('check')
    if (options.checkError !== undefined) throw options.checkError
    return options.offer ?? null
  })
  const download = vi.fn(async () => {
    calls.push('download')
    if (options.downloadError !== undefined) throw options.downloadError
  })
  const install = vi.fn(() => {
    calls.push('install')
    if (options.installError !== undefined) throw options.installError
  })
  const updater: Updater = { check, download, install }
  return { updater, check, download, install }
}

/** The launch's deps, each callback a spy, with only what a test names overridden. */
function depsWith(
  overrides: {
    updater?: Updater
    on?: boolean
    packaged?: boolean
    appImage?: string | undefined
    ask?: Deps['ask']
    downloading?: Deps['downloading']
    ready?: Deps['ready']
  } = {},
) {
  const load = vi.fn<() => Promise<Updater>>(async () => overrides.updater ?? fakeUpdater().updater)
  const ask = vi.fn<Deps['ask']>(overrides.ask ?? (async () => 'later' as const))
  const downloading = vi.fn<Deps['downloading']>(overrides.downloading ?? (() => {}))
  const ready = vi.fn<Deps['ready']>(overrides.ready ?? (async () => 'restart' as const))
  const failed = vi.fn<Deps['failed']>()
  const log = { error: vi.fn<(message: string, error: unknown) => void>() }
  const deps: Deps = {
    on: overrides.on ?? true,
    packaged: overrides.packaged ?? true,
    appImage: 'appImage' in overrides ? overrides.appImage : '/apps/have-fish.AppImage',
    load,
    ask,
    downloading,
    ready,
    failed,
    log,
  }
  return { deps, load, ask, downloading, ready, failed, log }
}

/** An EventEmitter standing in for electron-updater's AppUpdater. */
function fakeAppUpdater(result: FakeCheck | null = null, options: { installError?: Error } = {}) {
  const emitter = new EventEmitter()
  const checkForUpdates = vi.fn(async () => result)
  const downloadUpdate = vi.fn(async () => [])
  const quitAndInstall = vi.fn(() => {
    if (options.installError !== undefined) emitter.emit('error', options.installError)
  })
  // The fake check answer is partial, and EventEmitter's on/off return this, not AppUpdater.
  const au = Object.assign(emitter, {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    requestHeaders: null,
    checkForUpdates,
    downloadUpdate,
    quitAndInstall,
  }) as unknown as UpdaterLike
  return { au, emitter, checkForUpdates, downloadUpdate, quitAndInstall }
}

describe('updateAtLaunch', () => {
  test('does nothing when checking is off', async () => {
    const { deps, load, ask } = depsWith({ on: false })

    await updateAtLaunch(deps)

    expect(load).not.toHaveBeenCalled()
    expect(ask).not.toHaveBeenCalled()
  })

  test('does nothing when APPIMAGE is empty', async () => {
    const { deps, load } = depsWith({ appImage: '' })

    await updateAtLaunch(deps)

    expect(load).not.toHaveBeenCalled()
  })

  test('does nothing when the app is not packaged', async () => {
    const { deps, load } = depsWith({ packaged: false })

    await updateAtLaunch(deps)

    expect(load).not.toHaveBeenCalled()
  })

  test('does nothing when APPIMAGE is unset', async () => {
    const { deps, load } = depsWith({ appImage: undefined })

    await updateAtLaunch(deps)

    expect(load).not.toHaveBeenCalled()
  })

  test('asks nothing when no newer version is found', async () => {
    const fake = fakeUpdater([], { offer: null })
    const { deps, ask, downloading, failed, log } = depsWith({ updater: fake.updater })

    await updateAtLaunch(deps)

    expect(fake.check).toHaveBeenCalledOnce()
    expect(ask).not.toHaveBeenCalled()
    expect(fake.download).not.toHaveBeenCalled()
    expect(fake.install).not.toHaveBeenCalled()
    expect(downloading).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })

  test('logs a failed check and shows nothing', async () => {
    const fake = fakeUpdater([], { checkError: new Error('net::ERR_INTERNET_DISCONNECTED') })
    const { deps, ask, failed, log } = depsWith({ updater: fake.updater })

    await expect(updateAtLaunch(deps)).resolves.toBeUndefined()

    expect(ask).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledOnce()
  })

  test('offers a newer version and stops when Later is chosen', async () => {
    const offer = { version: '2.0.1', notes: 'Fixes' }
    const fake = fakeUpdater([], { offer })
    const { deps, ask, downloading, ready } = depsWith({
      updater: fake.updater,
      ask: async () => 'later',
    })

    await updateAtLaunch(deps)

    expect(ask).toHaveBeenCalledOnce()
    expect(ask).toHaveBeenCalledWith(offer)
    expect(fake.download).not.toHaveBeenCalled()
    expect(fake.install).not.toHaveBeenCalled()
    expect(downloading).not.toHaveBeenCalled()
    expect(ready).not.toHaveBeenCalled()
  })

  test('checks once at launch, never on a timer', async () => {
    vi.useFakeTimers()
    try {
      const fake = fakeUpdater([], { offer: { version: '2.0.1', notes: 'Fixes' } })
      const { deps, ask } = depsWith({ updater: fake.updater, ask: async () => 'later' })

      await updateAtLaunch(deps)
      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)

      expect(fake.check).toHaveBeenCalledOnce()
      expect(ask).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  test('downloads, asks again and installs in order when Update and restart, then Restart now, are chosen', async () => {
    const calls: string[] = []
    const fake = fakeUpdater(calls, { offer: { version: '2.0.1', notes: 'Fixes' } })
    const { deps, downloading, ready } = depsWith({
      updater: fake.updater,
      ask: async () => 'update',
      downloading: (version) => {
        calls.push(`downloading ${version}`)
      },
      ready: async (version) => {
        calls.push(`ready ${version}`)
        return 'restart'
      },
    })

    await updateAtLaunch(deps)

    expect(downloading).toHaveBeenCalledOnce()
    expect(downloading).toHaveBeenCalledWith('2.0.1')
    expect(ready).toHaveBeenCalledOnce()
    expect(ready).toHaveBeenCalledWith('2.0.1')
    expect(fake.download).toHaveBeenCalledOnce()
    expect(fake.install).toHaveBeenCalledOnce()
    expect(calls).toEqual(['check', 'downloading 2.0.1', 'download', 'ready 2.0.1', 'install'])
  })

  test('stops after the download when Later is chosen at the ready box', async () => {
    const fake = fakeUpdater([], { offer: { version: '2.0.1', notes: 'Fixes' } })
    const { deps, ready, failed, log } = depsWith({
      updater: fake.updater,
      ask: async () => 'update',
      ready: async () => 'later',
    })

    await expect(updateAtLaunch(deps)).resolves.toBeUndefined()

    expect(fake.download).toHaveBeenCalledOnce()
    expect(ready).toHaveBeenCalledOnce()
    expect(ready).toHaveBeenCalledWith('2.0.1')
    expect(fake.install).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })

  test('says a failed download failed and installs nothing', async () => {
    const fake = fakeUpdater([], {
      offer: { version: '2.0.1', notes: 'Fixes' },
      downloadError: new Error('offline'),
    })
    const { deps, downloading, ready, failed } = depsWith({
      updater: fake.updater,
      ask: async () => 'update',
    })

    await expect(updateAtLaunch(deps)).resolves.toBeUndefined()

    expect(downloading).toHaveBeenCalledWith('2.0.1')
    expect(ready).not.toHaveBeenCalled()
    expect(failed).toHaveBeenCalledOnce()
    expect(failed).toHaveBeenCalledWith('download')
    expect(fake.install).not.toHaveBeenCalled()
  })

  test('says an install failure failed and logs it', async () => {
    const error = new Error('EACCES')
    const fake = fakeUpdater([], {
      offer: { version: '2.0.1', notes: 'Fixes' },
      installError: error,
    })
    const { deps, failed, log } = depsWith({
      updater: fake.updater,
      ask: async () => 'update',
    })

    await expect(updateAtLaunch(deps)).resolves.toBeUndefined()

    expect(failed).toHaveBeenCalledOnce()
    expect(failed).toHaveBeenCalledWith('install')
    expect(log.error).toHaveBeenCalledOnce()
    expect(log.error).toHaveBeenCalledWith('the update did not install', error)
  })
})

describe('updaterOver', () => {
  test('never downloads or installs on its own', () => {
    const { au } = fakeAppUpdater()
    expect([au.autoDownload, au.autoInstallOnAppQuit]).toEqual([true, true])

    updaterOver(au)

    expect([au.autoDownload, au.autoInstallOnAppQuit]).toEqual([false, false])
  })

  test('sends a zero id in place of the one electron-updater keeps', () => {
    const { au } = fakeAppUpdater()
    expect(au.requestHeaders).toBeNull()

    updaterOver(au)

    expect(au.requestHeaders).toEqual({
      'x-user-staging-id': '00000000-0000-0000-0000-000000000000',
    })
  })

  test('keeps an error event from throwing', () => {
    const { au, emitter } = fakeAppUpdater()

    updaterOver(au)

    expect(() => emitter.emit('error', new Error('x'))).not.toThrow()
  })

  test('names the newer release and its plain-text notes', async () => {
    const { au } = fakeAppUpdater({
      isUpdateAvailable: true,
      updateInfo: { version: '2.0.1', releaseNotes: '<p>Fixes</p>' },
    })

    await expect(updaterOver(au).check()).resolves.toEqual({ version: '2.0.1', notes: 'Fixes' })
  })

  test('answers null when the release is not newer', async () => {
    const { au } = fakeAppUpdater({
      isUpdateAvailable: false,
      updateInfo: { version: '2.0.0' },
    })

    await expect(updaterOver(au).check()).resolves.toBeNull()
  })

  test('answers null when the check finds nothing', async () => {
    const { au } = fakeAppUpdater(null)

    await expect(updaterOver(au).check()).resolves.toBeNull()
  })

  test('quits to install, running the new version', () => {
    const { au, quitAndInstall } = fakeAppUpdater()

    updaterOver(au).install()

    expect(quitAndInstall).toHaveBeenCalledOnce()
    expect(quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  test('throws an install error, leaving one error listener', () => {
    const error = new Error('EACCES')
    const failing = fakeAppUpdater(null, { installError: error })
    const updater = updaterOver(failing.au)

    expect(() => updater.install()).toThrow(error)
    expect(failing.emitter.listenerCount('error')).toBe(1)

    const quiet = fakeAppUpdater()
    expect(() => updaterOver(quiet.au).install()).not.toThrow()
    expect(quiet.emitter.listenerCount('error')).toBe(1)
  })
})

describe('notesText', () => {
  test('turns GitHub HTML release notes into text', () => {
    const html =
      '<h2>What\'s Changed</h2>\n<ul>\n<li>Fix the total by <a href="https://github.com/lesterhan">@lesterhan</a> in <a href="https://github.com/lesterhan/have-fish/pull/801">#801</a></li>\n</ul>\n<p><strong>Full Changelog</strong>: <a href="https://github.com/lesterhan/have-fish/compare/v2.0.0...v2.0.1">v2.0.0...v2.0.1</a></p>'

    expect(notesText(html)).toBe(
      "What's Changed\n- Fix the total by @lesterhan in #801\nFull Changelog: v2.0.0...v2.0.1",
    )
  })

  test('decodes HTML entities', () => {
    expect(notesText('<p>Tom &amp; Jerry &lt;3 &quot;hi&quot; it&#39;s &#x27;ok&#x27;</p>')).toBe(
      `Tom & Jerry <3 "hi" it's 'ok'`,
    )
  })

  test('keeps escaped markup as plain text', () => {
    expect(notesText('<p>&lt;img src=x&gt;</p>')).toBe('<img src=x>')
  })

  test('decodes an entity only once', () => {
    expect(notesText('<p>&#38;lt;b&#38;gt;</p>')).toBe('&lt;b&gt;')
  })

  test('keeps an out-of-range entity as written', () => {
    expect(notesText('<p>a &#1114112; b</p>')).toBe('a &#1114112; b')
  })

  test('breaks lines on a br tag', () => {
    expect(notesText('<p>one<br>two<br/>three</p>')).toBe('one\ntwo\nthree')
  })

  test('joins a list of release notes with a blank line', () => {
    expect(
      notesText([
        { version: '2.0.1', note: '<p>B</p>' },
        { version: '2.0.0', note: '<p>A</p>' },
      ]),
    ).toBe('B\n\nA')
  })

  test('answers nothing for a release with no note', () => {
    expect(notesText([{ version: '2.0.1', note: null }])).toBe('')
  })

  test('answers nothing for absent or empty notes', () => {
    expect(notesText(null)).toBe('')
    expect(notesText(undefined)).toBe('')
    expect(notesText('')).toBe('')
  })

  test('cuts notes past fifteen lines with an ellipsis', () => {
    const items = Array.from({ length: 30 }, (_, i) => `<li>Item ${i + 1}</li>`).join('')
    const expected = [...Array.from({ length: 15 }, (_, i) => `- Item ${i + 1}`), '…'].join('\n')

    expect(notesText(`<ul>${items}</ul>`)).toBe(expected)
  })

  test('keeps fifteen lines without an ellipsis', () => {
    const items = Array.from({ length: 15 }, (_, i) => `<li>Item ${i + 1}</li>`).join('')
    const expected = Array.from({ length: 15 }, (_, i) => `- Item ${i + 1}`).join('\n')

    expect(notesText(`<ul>${items}</ul>`)).toBe(expected)
    expect(notesText(`<ul>${items}</ul>`)).not.toContain('…')
  })
})

describe('the boxes and their answers', () => {
  test('offers the version and what changed with two buttons', () => {
    expect(offerDialog({ version: '2.0.1', notes: 'Fixes' })).toMatchObject({
      buttons: ['Update and restart', 'Later'],
      defaultId: 0,
      cancelId: 1,
      message: 'have-fish 2.0.1 is out.',
      detail: 'Fixes',
    })
  })

  test('says a release does not say what changed', () => {
    expect(offerDialog({ version: '2.0.1', notes: '' }).detail).toBe(
      "This release doesn't say what changed.",
    )
  })

  test('reads Update from its button index, and Later otherwise', () => {
    const o = offerDialog({ version: '2.0.1', notes: '' })
    expect(choiceOf(o.buttons?.indexOf('Update and restart') ?? -1)).toBe('update')
    expect(choiceOf(o.cancelId ?? 0)).toBe('later')
  })

  test('offers to restart with Restart now and Later', () => {
    expect(readyDialog('2.0.1')).toMatchObject({
      type: 'info',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
      message: 'have-fish 2.0.1 is ready.',
      detail: copy.updates.readyDetail,
    })
  })

  test('reads Restart now from its button index, and Later otherwise', () => {
    const r = readyDialog('2.0.1')
    expect(restartOf(r.buttons?.indexOf('Restart now') ?? -1)).toBe('restart')
    expect(restartOf(r.cancelId ?? 0)).toBe('later')
  })

  test('says a failed download failed with its own words', () => {
    expect(failedDialog('download')).toMatchObject({
      type: 'error',
      message: "have-fish couldn't update",
      detail: copy.updates.failed.download,
    })
  })

  test('says a failed install failed with its own words', () => {
    const dialog = failedDialog('install')
    expect(dialog.detail).toBe(copy.updates.failed.install)
    expect(dialog.detail).not.toBe(copy.updates.failed.download)
  })
})
