// Main's entry: one instance, the ledger opened, the commands wired, then the window,
// and once it shows, the update check.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
} from 'electron'
import { copy } from '../copy'
import { ACTION, CHANGED, COMMAND, TYPING } from '../shared/channels'
import type { Changed, Typing } from '../shared/commands'
import { backgroundFor } from '../shared/theme/derive'
import { type ThemeChoice, themeSourceOf } from '../shared/theme/theme'
import { runCommand } from './commands/run'
import { type Context, contextFor } from './context'
import type { Ledger } from './db/ledger'
import { readOrCreateInstallId } from './install-id'
import { type Machine, settingsIn } from './machine'
import { menuTemplate } from './menu'
import { appName, ledgerDir } from './paths'
import { APP_URL, CSP, contentTypeOf, devServerFor, fileFor, isAppUrl } from './protocol'
import { ratesFrom, ratesUrlFor } from './rate-source'
import { type Answer, startLedger } from './start'
import { typingFrom, undoItems } from './undo/menu'
import {
  choiceOf,
  failedDialog,
  offerDialog,
  readyDialog,
  restartOf,
  updateAtLaunch,
  updaterOver,
} from './updates'
import { createWindow, denyPermissions } from './window'

/** Set by `electron-vite dev`: the renderer comes from Vite's dev server, with hot reload. */
const devServer = devServerFor(app.isPackaged, process.env)
const log = { info: console.info, error: console.error }

// Before `ready`: `app://` behaves like https, so the page gets a real origin for 'self'.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

const name = appName(app.isPackaged)
// Before the lock, which is held per `userData` folder.
app.setPath('userData', join(app.getPath('appData'), name))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let window: BrowserWindow | undefined
  let ledger: Ledger | undefined

  // A second launch brings the first one forward instead.
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => ledger?.close())

  app.whenReady().then(() => {
    try {
      ledger = open()
    } catch (e) {
      log.error('opening the ledger threw', e)
      dialog.showErrorBox(copy.dialogs.failedToStart.title, copy.dialogs.failedToStart.message)
    }
    if (ledger === undefined) return app.quit()

    denyPermissions()
    serveRenderer(join(import.meta.dirname, '../renderer'))
    const machine = settingsIn(app.getPath('userData'))
    // Before the page loads: its stylesheet's media query then picks the scheme on the first frame.
    const showTheme = (choice: ThemeChoice) => {
      nativeTheme.themeSource = themeSourceOf(choice)
      window?.setBackgroundColor(backgroundFor(choice, nativeTheme.shouldUseDarkColors))
    }
    showTheme(machine.theme())
    // Following the system, the window's own background follows it too.
    nativeTheme.on('updated', () =>
      window?.setBackgroundColor(backgroundFor(machine.theme(), nativeTheme.shouldUseDarkColors)),
    )
    const ctx = contextFor({
      ledger,
      announce,
      machine,
      showTheme,
      copy: (text) => clipboard.writeText(text),
      chooseSavePath: (options) =>
        window === undefined ? '' : dialog.showSaveDialogSync(window, options),
      rateSource: ratesFrom(ratesUrlFor(app.isPackaged, process.env)),
    })
    let typing: Typing = { undo: false, redo: false }
    // Rebuilt whenever Undo or Redo would say something else: not every platform relabels an item.
    const showMenu = () => {
      const menu = menuTemplate({
        packaged: app.isPackaged,
        mac: process.platform === 'darwin',
        run: (id) => window?.webContents.send(ACTION, id),
        undo: undoItems(ctx.history, typing),
        theme: ctx.machine.theme(),
        density: ctx.machine.density(),
      })
      Menu.setApplicationMenu(Menu.buildFromTemplate(menu))
    }
    handleCommands(ctx, showMenu)
    ipcMain.on(TYPING, (event, said: unknown) => {
      if (!isAppUrl(event.senderFrame?.url ?? '', devServer)) return
      const next = typingFrom(said)
      if (next.undo === typing.undo && next.redo === typing.redo) return
      typing = next
      showMenu()
    })
    showMenu()
    window = createWindow(
      join(import.meta.dirname, '../preload/index.cjs'),
      devServer ?? APP_URL,
      backgroundFor(machine.theme(), nativeTheme.shouldUseDarkColors),
    )
    const created = window
    created.once('ready-to-show', () => void checkAtLaunch(machine, created))
  })
}

/** The ledger, or undefined once the person has been told why not. */
function open(): Ledger | undefined {
  const userData = app.getPath('userData')
  const opened = startLedger({
    dir: ledgerDir({
      env: process.env,
      platform: process.platform,
      home: app.getPath('home'),
      userData,
      name,
    }),
    installId: readOrCreateInstallId(userData),
    now: Date.now(),
    configDir: userData,
    ask: askToStartNew,
  })
  if (opened === 'quit') return undefined
  if (opened.ok) return opened.value
  const { title, message } = copy.dialogs.cannotOpen(opened.failure)
  dialog.showErrorBox(title, message)
  return undefined
}

function askToStartNew(path: string): Answer {
  const { title, detail, quit, start } = copy.dialogs.ledgerMissing(path)
  return dialog.showMessageBoxSync({
    type: 'warning',
    title,
    message: title,
    detail,
    buttons: [quit, start],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  }) === 1
    ? 'new'
    : 'quit'
}

function serveRenderer(root: string): void {
  protocol.handle('app', async (request) => {
    const file = fileFor(root, request.url)
    if (file === null) return new Response(null, { status: 404 })
    try {
      const body = await readFile(file)
      return new Response(body, {
        headers: { 'content-type': contentTypeOf(file), 'content-security-policy': CSP },
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}

/** Runs each command from the window, then shows the menu again: its Undo may name a new step. */
function handleCommands(ctx: Context, showMenu: () => void): void {
  ipcMain.handle(COMMAND, async (event, name: unknown, input: unknown) => {
    // Only the app's own page; anything else that reached IPC gets nothing.
    if (!isAppUrl(event.senderFrame?.url ?? '', devServer)) {
      throw new Error('commands are for the app’s own window')
    }
    const ran = await runCommand(ctx, name, input, log)
    showMenu()
    return ran
  })
}

function announce(changed: Changed[]): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(CHANGED, changed)
}

/** Once the window shows, asks GitHub for a newer version when this machine allows it. */
function checkAtLaunch(machine: Machine, window: BrowserWindow): Promise<void> {
  return updateAtLaunch({
    on: machine.checkUpdates(),
    packaged: app.isPackaged,
    appImage: process.env.APPIMAGE,
    // CommonJS: its exports are the import's default.
    load: async () => updaterOver((await import('electron-updater')).default.autoUpdater),
    ask: async (offer) =>
      choiceOf((await dialog.showMessageBox(window, offerDialog(offer))).response),
    downloading: (version) => window.setTitle(copy.updates.downloading(version)),
    ready: async (version) => {
      window.setTitle(copy.app.name)
      return restartOf((await dialog.showMessageBox(window, readyDialog(version))).response)
    },
    failed: (step) => {
      window.setTitle(copy.app.name)
      void dialog.showMessageBox(window, failedDialog(step))
    },
    log,
  })
}
