// Starts the app against a throwaway home, so no test touches your real ledger, and reaches its
// window over Chrome's DevTools protocol. That works the same for out/ and for a packaged binary,
// whose fuses turn off the `--inspect` that Playwright's own Electron launcher needs.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { addDays, calendarDateAt } from '@have-fish/core/calendar-date'
import electron from 'electron'
import { chromium, type Locator, type Page } from 'playwright-core'
import { expect, onTestFinished } from 'vitest'
import { copy } from '../copy'
import { openLedger } from '../main/db/ledger'
import { readOrCreateInstallId } from '../main/install-id'
import { applyLocal } from '../main/ledger/apply'
import { aSetting, NOW, ok } from '../main/ledger/fixtures'
import { day, todayIn } from '../renderer/format'

const desktop = join(import.meta.dirname, '..')

/** A packaged app to test instead of out/: `E2E_APP=dist/linux-unpacked/have-fish`. */
const packaged = process.env.E2E_APP

/**
 * A folder standing in for the home directory, its ledger with `chosen` as home (none for null);
 * deleted when the test finishes.
 */
export function aHome(chosen: string | null = 'CAD'): string {
  const home = mkdtempSync(join(tmpdir(), 'havefish-e2e-'))
  // Retried: Chromium's helper processes can still be writing as the app exits.
  onTestFinished(() =>
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  )
  if (chosen !== null) writeInto(home, [aSetting({ chosen })])
  return home
}

/** The app's folder name: a packaged build's, or a dev run's. */
const appName = packaged ? 'have-fish' : 'have-fish-dev'

/** Where the app keeps its ledger, under `home`. */
export const ledgerDirIn = (home: string) => join(home, 'data', appName)

/** Where the app keeps this machine's settings (`settings.json`), under `home`. */
export const settingsDirIn = (home: string) => join(home, 'config', appName)

/** Writes `docs` into `home`'s ledger before the app opens it, as another computer would. */
export function writeInto(home: string, docs: unknown[]): void {
  const opened = openLedger({
    dir: ledgerDirIn(home),
    installId: readOrCreateInstallId(settingsDirIn(home)),
    now: NOW,
  })
  if (!opened.ok) throw new Error('the ledger could not be made')
  ok(applyLocal(opened.value, docs, NOW))
  opened.value.close()
}

/** How to start the app as a person would, for `home`, with any `extra` environment. */
export function commandFor(home: string, extra: Record<string, string> = {}) {
  return {
    exe: packaged ? resolve(packaged) : (electron as unknown as string),
    args: [
      ...(packaged ? [] : [desktop]),
      // Chromium refuses to run its sandbox as root, which is how CI containers run.
      ...(process.env.NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    ],
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(home, 'config'),
      XDG_DATA_HOME: join(home, 'data'),
      NODE_OPTIONS: '',
      ...extra,
    },
  }
}

export type Running = {
  page: Page
  /** How many windows are open. */
  windows(): number
  /**
   * Presses keys on the keyboard, as xdotool names them (`ctrl+n`). Playwright's own keys come
   * through DevTools, which Electron's menu never sees.
   */
  press(keys: string): void
  /** Closes the window, as a person quits, and waits for the app to exit. */
  quit(): Promise<void>
}

export async function launch(home: string, extra?: Record<string, string>): Promise<Running> {
  const { exe, args, env } = commandFor(home, extra)
  const child = spawn(exe, [...args, '--remote-debugging-port=0'], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  const exited = once(child, 'exit')
  onTestFinished(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    child.kill('SIGTERM')
    const killer = setTimeout(() => child.kill('SIGKILL'), 5_000)
    await exited
    clearTimeout(killer)
  })

  const browser = await chromium.connectOverCDP(await devtoolsUrl(child))
  const context = browser.contexts()[0]
  if (context === undefined) throw new Error('the app has no browser context')
  const page = context.pages()[0] ?? (await context.waitForEvent('page'))
  // Playwright pins a page it connects to at light; the app's theme decides instead.
  await page.emulateMedia({ colorScheme: null })
  await page.waitForSelector('nav[aria-label=Places]')
  // The page is ready before the window shows (see #582); keys need the window on screen.
  await page.waitForFunction(() => document.visibilityState === 'visible')
  // The waits above keep the default 30s for a cold start; a test's give up at 10s.
  page.setDefaultTimeout(10_000)

  return {
    page,
    windows: () => context.pages().length,
    press: (keys) => pressKeys(child, keys),
    async quit() {
      await page.close()
      await exited
    },
  }
}

/** Real key presses on the app's X window: xdotool, under xvfb-run. */
function pressKeys(child: ChildProcess, keys: string): void {
  const xdotool = (...args: string[]) =>
    execFileSync('xdotool', args, { encoding: 'utf8', timeout: 10_000, stdio: 'pipe' })
  const window = findWindow(child, xdotool)
  xdotool('windowfocus', '--sync', window)
  xdotool('key', '--clearmodifiers', keys)
}

/**
 * The app's visible X window. Searched again until it's there: on a cold start the window can be
 * slow to show, and a search that meets a window as it's made or destroyed fails with BadWindow.
 */
function findWindow(child: ChildProcess, xdotool: (...args: string[]) => string): string {
  const deadline = Date.now() + 30_000
  let last: unknown
  while (Date.now() < deadline) {
    try {
      const found = xdotool('search', '--onlyvisible', '--pid', String(child.pid)).split('\n')[0]
      if (found) return found
    } catch (e) {
      // None yet, or BadWindow from a window in flux: look again.
      last = e
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
  }
  throw new Error('pressing keys needs xdotool, and the app on an X display (xvfb-run -a)', {
    cause: last,
  })
}

/** Chromium prints where its DevTools listen, once they do. */
function devtoolsUrl(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let seen = ''
    child.stderr?.on('data', (chunk) => {
      seen += String(chunk)
      const url = /DevTools listening on (ws:\/\/\S+)/.exec(seen)?.[1]
      if (url !== undefined) resolve(url)
    })
    child.once('exit', (code) => reject(new Error(`the app exited (${code}) before its window`)))
  })
}

// Elements are found by role and accessible name, never by class, so a restyle can't break a
// test about behaviour. `selectors.test.ts` holds the suite to it.

/** Add account, where the accounts are listed: it opens the form. */
export const ADD_ACCOUNT = 'role=button[name="Add account"s]'
/** Accounts' two tabs, by their words. */
export const ACCOUNTS_TAB = 'role=tab[name="Accounts"s]'
export const CURRENCIES_TAB = 'role=tab[name="Currencies"s]'
/** The Currencies tab's panel, found by its tab's words. */
export const CURRENCIES_PANEL = 'role=tabpanel[name="Currencies"s]'
/** The form that adds an account, in its pane. */
export const ADDING = 'section[aria-label="The account"] form[aria-label="Add an account"]'

/** Currencies chosen, as a person clicks its tab; a failure while it isn't. */
export async function chooseCurrencies(page: Page): Promise<void> {
  await page.click(CURRENCIES_TAB)
  await expect.poll(() => page.getAttribute(CURRENCIES_TAB, 'aria-selected')).toBe('true')
}

/** Each currency I hold, as the list's options: not the home line above, nor the pane's rows. */
export const listedCurrencies = (page: Page) =>
  page.locator(`${CURRENCIES_PANEL} >> role=listbox[name="Currencies"s] >> role=option`)

/** The home currency's line, above the list. */
export const homeLine = (page: Page) =>
  page.locator(`${CURRENCIES_PANEL} >> text=is your home currency`)

/** The picked currency's pane, titled with its rate. */
export const CURRENCY_PANE = 'role=region[name="The currency"s]'

/** What the pane is titled: `EUR · 1 CAD = 0.7619 EUR`. */
export const currencyTitle = (page: Page) => page.locator(`${CURRENCY_PANE} >> role=heading`)

/** The pane's rows: each arrival the picked currency's cost comes from. */
export const currencyRows = (page: Page) =>
  page.locator('role=listbox[name="Where its cost comes from"s] >> role=option')

/** The pane's day rates: each rate the ledger holds for the picked currency, newest day first. */
export const dayRates = (page: Page) =>
  page.locator('role=listbox[name="Day rates"s] >> role=option')

/** The field under a day rate's row that changes it. */
export const RATE_FIELD = `${CURRENCY_PANE} >> input[name=rate]`

/** Adds an account on the Accounts place, kept to `currency` if given, then back to the ledger. */
export async function addAccount(page: Page, name: string, kind: string, currency?: string) {
  await goTo(page, 'Accounts')
  await page.click(ADD_ACCOUNT)
  await page.fill(`${ADDING} input[name=name]`, name)
  await page.selectOption(`${ADDING} select[name=kind]`, kind)
  if (currency !== undefined) await page.selectOption(`${ADDING} select[name=currency]`, currency)
  await page.locator(`${ADDING} input[name=name]`).press('Enter')
  // A child's line shows only its last part, after a colon: `wise:cad` is `:cad` under `wise`.
  const line = name.includes(':') ? `:${name.split(':').at(-1)}` : name
  await page.waitForSelector(
    `ol[aria-label=Accounts] li[data-id] [data-cell=name]:text-is("${line}")`,
  )
  await goTo(page, 'Ledger')
}

/** The button that closes a pane, scoped to its pane. */
export const BACK = 'role=button[name="Back to the list"s]'

/** The line that writes a spend, open above the ledger's today. */
export const WRITE = 'form[aria-label="Write down a spend"]'
/** The batch under the line: the spends this opening of the line has written. */
export const BATCH = 'ol[aria-label="Just written"]'

/** Opens the line if it isn't open, then puts the cursor in its amount. */
export async function openComposer(page: Page): Promise<void> {
  if ((await page.locator(WRITE).count()) === 0) {
    await page.getByRole('button', { name: /\+ New/ }).click()
  }
  await page.locator(`${WRITE} input[name=amount]`).waitFor()
  // The line takes the cursor once it's drawn; a test can then move it where it wants.
  await page.waitForFunction(
    () => document.activeElement?.closest('form[aria-label="Write down a spend"]') !== null,
  )
}

/**
 * Types `amount`, Tab, `description` and Enter in a fresh line; hands back where a refusal says
 * why.
 */
export async function enterLine(
  page: Page,
  amount: string,
  description = 'Coffee',
): Promise<Locator> {
  await openComposer(page)
  await page.locator(AMOUNT).focus()
  await page.keyboard.type(amount)
  await page.keyboard.press('Tab')
  await page.keyboard.type(description)
  await page.keyboard.press('Enter')
  return page.locator(WHY)
}

/** Two animation frames: past the tick that would draw a layer. */
export const twoFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )

// Where the cursor is. A test polls these, since it lands a flush after the key that moves it.

/** The name of the control holding the cursor, else its tag: `amount`, or `OL`. */
export const focusedName = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.getAttribute('name') ?? document.activeElement?.tagName,
  )

/** Opens the question a starting balance is typed in, and waits for the cursor in its amount. */
export async function askStart(page: Page): Promise<void> {
  await page.click('section[aria-label="The account"] details summary')
  await expect.poll(() => focusedName(page)).toBe('start')
}

/**
 * Adds an account with a start, and what it cost when given, from the Accounts place: the form,
 * the start question, then Enter.
 */
export async function addAccountStarting(
  page: Page,
  name: string,
  kind: string,
  currency: string | undefined,
  start: string,
  cost?: string,
): Promise<void> {
  await page.click(ADD_ACCOUNT)
  await page.fill(`${ADDING} input[name=name]`, name)
  await page.selectOption(`${ADDING} select[name=kind]`, kind)
  if (currency !== undefined) await page.selectOption(`${ADDING} select[name=currency]`, currency)
  await askStart(page)
  await page.keyboard.type(start)
  await page.keyboard.press('Tab')
  await expect.poll(() => focusedName(page)).toBe('cost')
  if (cost !== undefined) await page.keyboard.type(cost)
  await page.keyboard.press('Enter')
}

/** What the control holding the cursor is called, read out: a chip's part, such as `What for`. */
export const focusedLabel = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement?.getAttribute('aria-label') ??
      document.activeElement?.getAttribute('name') ??
      document.activeElement?.tagName,
  )

/** Whether the cursor is on a Fetch that asks first. */
export const focusedAsks = (page: Page) =>
  page.evaluate(() => document.activeElement?.hasAttribute('data-asks') ?? false)

/** The words of the control holding the cursor, read as its text; '' on one with none. */
export const focusedText = (page: Page) =>
  page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')

/**
 * What the control holding the cursor is about, read out: the text its aria-describedby points
 * to, its ids' words joined; '' with none.
 */
export const focusedDescription = (page: Page) =>
  page.evaluate(() =>
    (document.activeElement?.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter((id) => id !== '')
      .map((id) => document.getElementById(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '')
      .join(' '),
  )

/** Where: the nearest labelled form, section, list, place or dialog, then its name or its tag. */
export const focusedIn = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    const where = el?.closest('form, section, ol, nav, main, dialog, [role=dialog]')
    return `${where?.getAttribute('aria-label')} ${el?.getAttribute('name') ?? el?.tagName}`
  })

/** The id of the element with the cursor: which field, where one field of a dialog can't say. */
export const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '')

/** What a control's box is, so two boxes can be compared; a failure while it has none. */
export async function boxOf(page: Page, target: string) {
  const box = await page.locator(target).boundingBox()
  if (box === null) throw new Error(`${target} has no box to measure`)
  return box
}

/** The tab holding the cursor, by its words; null when the cursor is on no tab. */
export const focusedTab = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    return el?.getAttribute('role') === 'tab' ? el.textContent : null
  })

/** A spend's details, open under its row in the ledger. */
export const PANE = 'section[aria-label="The spend"]'

/** Opens a spend's details as a person does: a click selects its row, and another opens it. */
export async function openSpend(row: Locator, card = PANE): Promise<void> {
  await row.click()
  await row.click()
  await row.page().waitForSelector(card)
}

/** Each row's cells as text, in reading order: the row as a person sees it. */
export const cellsOf = (rows: Locator) =>
  rows.evaluateAll((items) =>
    items.map((row) => [...row.children].map((c) => c.textContent?.trim() ?? '')),
  )

/** A path picker's options as whole paths: `expenses:food`, or the path a new one would make. */
export const offeredPaths = (options: Locator) =>
  options.evaluateAll((items) =>
    items.map(
      (option) =>
        option.querySelector('[data-path]')?.getAttribute('data-path') ??
        option.querySelector('[data-create]')?.getAttribute('data-create') ??
        '',
    ),
  )

const ROOTS = ['assets', 'liabilities', 'expenses', 'income']

/**
 * Types a name into a path picker and clicks its option, as a person does: the path it names,
 * else the one Create would make. Leaving without a pick puts the field back.
 */
export async function pickPath(page: Page, field: string, name: string): Promise<void> {
  await page.fill(field, name)
  const list = await page.getAttribute(field, 'aria-controls')
  const named = ROOTS.flatMap((root) => [
    `[data-path="${root}:${name}"]`,
    `[data-create="${root}:${name}"]`,
  ])
  await page.locator(`#${list} [role=option]`, { has: page.locator(named.join(', ')) }).click()
}

/** An open spend's chip for a part: `amount`, `description`, `from`, `date`, `to` or `charged`. */
export const chip = (part: string, card = PANE) => `${card} [id$="-chip-${part}"]`

/** A converted spend's or an exchange's second sentence in its card: what paid, and the rate. */
export const CONVERTED = `${PANE} p:has([aria-label="Charged"])`

/** That second sentence, its spaces made one. */
export const convertedLine = async (page: Page) =>
  ((await page.locator(CONVERTED).textContent()) ?? '').replace(/\s+/g, ' ').trim()

/** Opens a chip in an open spend's details: a click, as a person does it. */
export async function openChip(page: Page, part: string, card = PANE) {
  await page.click(chip(part, card))
  await page.waitForSelector(`${card} input[name=${part}], ${card} [role=combobox][name=${part}]`)
}

/** The details' From: the path the spend came out of, as words (`liabilities visa`). */
export const fromLine = (page: Page) => page.locator(`${chip('from')}`)

/** Opens the selected spend's details with Enter on its list, as the keys do. */
export async function openSelected(page: Page, list = 'ol[aria-label=Ledger]', card = PANE) {
  await page.focus(list)
  await page.keyboard.press('Enter')
  await page.waitForSelector(card)
}

/**
 * Types a spend the way a person does: + New, amount, Tab, what for, Enter, then Esc. The line
 * stays open after Enter, its spend in the batch under it; Esc closes it, waiting for that spend
 * to join the batch first, and returns once the line is gone.
 */
export async function writeDown(page: Page, amount: string, description: string): Promise<void> {
  await enterLine(page, amount, description)
  await page.keyboard.press('Escape')
  await page.waitForSelector(WRITE, { state: 'detached' })
}

/** Lunch, Coffee and Tea, newest first in the list. */
export async function threeSpends(page: Page) {
  for (const [amount, what] of [
    ['12', 'Lunch'],
    ['4.50', 'Coffee'],
    ['3', 'Tea'],
  ] as const) {
    const before = (await rows(page)).length
    await writeDown(page, amount, what)
    await expect.poll(() => rows(page)).toHaveLength(before + 1)
  }
}

/** A day as the window shows it, today being today where this machine is. */
export const shownDay = (date: string) => day(date, todayIn())

/** The zone a dated e2e spend uses: the window's own, so `shownDay` reads the same day. */
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

/** The day `days` back from today, as the composer's date field takes it. */
export const daysAgo = (days: number): string =>
  calendarDateAt(Date.now() - days * 86_400_000, ZONE)

/**
 * Spend rows as cells: the day, from the band above its first row; the description; the amount.
 * Rows found by role, cells by what they hold.
 */
export const spendCells = (rows: Locator) =>
  rows.evaluateAll((items) => {
    let day = ''
    return items.map((li) => {
      day = li.querySelector(':scope > div time')?.textContent?.trim() ?? day
      const cell = (name: string) =>
        li.querySelector(`[data-cell=${name}]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
      return [day, cell('description'), cell('amount')]
    })
  })

/** The ledger as text, one row per spend: its day, description, amount. */
export const rows = (page: Page) =>
  spendCells(page.locator('ol[aria-label=Ledger] [role=option]')).then((all) =>
    all.map((cells) => cells.join(' | ')),
  )

/** The Ledger's selected row: its cells, and its hint while the list has the cursor. */
export const selectedRow = (page: Page) =>
  page.locator('ol[aria-label=Ledger] > [role=option][aria-selected=true]')

/** The Accounts list as text, one line per account: its cells joined. */
export const accountLines = (page: Page) =>
  page
    .locator('ol[aria-label=Accounts] li')
    .evaluateAll((items) =>
      items.map((li) =>
        [...li.querySelectorAll('[data-cell]')].map((c) => c.textContent?.trim() ?? '').join(' | '),
      ),
    )

/** Go to a place by the Places nav, as a person clicks it. */
export const goTo = (page: Page, place: string) =>
  page.click(`nav[aria-label=Places] button:has-text("${place}")`)

/** The list beside the tree: the spends behind the row picked. */
export const BEHIND = 'ol[aria-label="Its spends"]'

/** The spend open beside Reports' tree: its card. */
export const PICKED = `section[aria-label="${copy.reports.card.label}"]`

/** The Reports tree, its rows one per category. */
export const REPORT_TREE = 'ol[aria-label="Spending by category"]'

/** The tree's rows as `name | this week | last week | the change`, in the order they show. */
export const reportTree = (page: Page) =>
  page.evaluate((list) => {
    // A figure's cell leaves out what the window hides: its tooltip, under a resting pointer. The
    // name cell keeps its ▶ and ▼, which the reports read through here.
    const cell = (li: Element, name: string) => {
      const found = li.querySelector(`[data-cell=${name}]`)?.cloneNode(true)
      if (!(found instanceof Element)) return ''
      if (name !== 'name') {
        for (const hidden of found.querySelectorAll('[aria-hidden=true]')) hidden.remove()
      }
      return found.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    }
    return [...(document.querySelector(list)?.querySelectorAll('li') ?? [])].map((li) =>
      ['name', 'shown', 'before', 'change'].map((name) => cell(li, name)).join(' | '),
    )
  }, REPORT_TREE)

/** Reports' header line: what went out against the week before. The place showing is the main. */
export const reportSums = (page: Page) => page.getByRole('main').locator('header p').innerText()

/** The tree's row whose name contains `name`, as a person reads it. */
export const treeRow = (page: Page, name: string) =>
  page.locator(`${REPORT_TREE} li`).filter({ hasText: name }).first()

/** The headings over a list, each with its name and edges: the block above the list's scroll. */
export const headingsOver = (page: Page, list: string) =>
  page.evaluate((selector) => {
    // The list's own block holds maybe the composer, then the headings, then the scroller.
    const block = document.querySelector(selector)?.parentElement?.parentElement
    const headings = block?.querySelector(':scope > [data-headings]')
    return [...(headings?.children ?? [])].map((element) => {
      const { left, right } = element.getBoundingClientRect()
      return { name: element.textContent, left, right }
    })
  }, list)

/** The composer's amount: the field a spend is typed into. */
export const AMOUNT = `${WRITE} input[name=amount]`

/** Where the line says why a part was refused. */
export const WHY = `${WRITE} [role=alert]`

/**
 * `amount` from a cash wallet kept to `currency`, no rate anywhere. `on` is its day, today when
 * left out; a second spend from the wallet passes `addWallet` false. `to` is its To, Unsorted
 * when left out.
 */
export async function fromWallet(
  page: Page,
  wallet: string,
  currency: string,
  amount: string,
  on = '',
  addWallet = true,
  to = '',
) {
  const before = (await rows(page)).length
  if (addWallet) await addAccount(page, wallet, 'cash', currency)
  await openComposer(page)
  await pickPath(page, `${WRITE} input[name=from]`, wallet)
  await page.fill(AMOUNT, amount)
  if (on !== '') await page.fill(`${WRITE} input[name=date]`, on)
  if (to !== '') await pickPath(page, `${WRITE} input[name=to]`, to)
  await page.press(AMOUNT, 'Enter')
  await page.keyboard.press('Escape')
  await expect.poll(() => rows(page)).toHaveLength(before + 1)
}

/** `code` picked as the home currency in Settings, None for null, then back to the Ledger. */
export async function chooseHome(page: Page, code: string | null): Promise<void> {
  await goTo(page, 'Settings')
  await page
    .getByRole('combobox', { name: copy.settings.home })
    .selectOption(code === null ? { label: copy.settings.none } : code)
  // Main's own answer, not the select's value: selectOption sets that before it returns.
  await expect.poll(() => keptHome(page)).toBe(code)
  await goTo(page, 'Ledger')
}

/** What main answers `home.get` now, asked through the page's bridge as the window asks it. */
export const keptHome = (page: Page) =>
  page.evaluate(async () => {
    type Answer = { ok: boolean; value?: { currency?: string | null } }
    const { haveFish } = window as unknown as {
      haveFish: { invoke(name: string, input: unknown): Promise<Answer> }
    }
    const asked = await haveFish.invoke('home.get', {})
    return asked.ok ? asked.value?.currency : ''
  })

/** A rate typed for `date` through the page's bridge: one of `currency` is `rate` of home. */
export async function typedRate(page: Page, date: string, currency: string, rate: string) {
  const ok = await page.evaluate(
    async (input) => {
      type Answer = { ok: boolean }
      const { haveFish } = window as unknown as {
        haveFish: { invoke(name: string, input: unknown): Promise<Answer> }
      }
      const asked = await haveFish.invoke('rate.write', input)
      return asked.ok
    },
    { date, currency, rate },
  )
  expect(ok).toBe(true)
}

/** What `control` is described by, read out: the note under it. */
export const descriptionOf = (control: Locator) =>
  control.evaluate((element) => {
    const id = element.getAttribute('aria-describedby') ?? ''
    return id
      .split(' ')
      .map((one) => document.getElementById(one)?.textContent?.trim() ?? '')
      .join(' ')
      .trim()
  })

/** What the stand-in answers for a currency: a failed status, or the days it published. */
export type Answers = Record<string, { status?: number; start?: string; end?: string | null }>

/**
 * frankfurter.dev's stand-in: `rate` CAD for one of any currency each day asked, or `status`.
 * `by` names, per asked base, a failed `status`, or the `start` and `end` of what it published;
 * its coverage answers that end, or 422 for none.
 */
export async function aRateService(rate = '0.0091', status = 200, by: Answers = {}) {
  let asked = 0
  let answers = by
  const askedBases: string[] = []
  const server = createServer((request, response) => {
    asked += 1
    const at = new URL(request.url ?? '', 'http://127.0.0.1')
    const base = at.searchParams.get('base') ?? ''
    const quotes = at.searchParams.get('quotes') ?? ''
    const one = answers[base]
    const failed = one?.status ?? status
    if (failed !== 200) {
      // A failed request answers after a moment, as a network's failure does: the app's wait shows.
      setTimeout(() => {
        if (response.destroyed) return
        response.writeHead(failed)
        response.end()
      }, 150)
      return
    }
    const end = one?.end
    if (at.pathname.endsWith('/coverage')) {
      if (end === undefined || end === null) {
        response.writeHead(422)
        response.end()
        return
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(`{"end_date":"${end}"}`)
      return
    }
    askedBases.push(base)
    const from = at.searchParams.get('from') ?? ''
    const to = at.searchParams.get('to') ?? ''
    // A currency in `by` with a start or an end publishes only the days between; the rest cover
    // every day asked.
    const first = one?.start !== undefined && one.start > from ? one.start : from
    const last = end === undefined ? to : end
    const rates = []
    for (let day = first; last !== null && day <= last; day = addDays(day, 1)) {
      rates.push(`{"date":"${day}","base":"${base}","quote":"${quotes}","rate":${rate}}`)
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(`[${rates.join(',')}]`)
  })
  server.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  onTestFinished(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  )
  const { port } = server.address() as AddressInfo
  return {
    env: { HAVE_FISH_RATES_URL: `http://127.0.0.1:${port}/v2/rates` },
    asked: () => asked,
    /** Each rates ask's base, in the order asked; a coverage ask names none. */
    bases: () => askedBases,
    /** What it answers from now on, for every request after it. */
    answer: (next: Answers) => {
      answers = next
    },
  }
}

/** The Fetch that asks first, in `around`: the pane's summary, or the popover's button. */
export const fetchThatAsks = (around: Locator) =>
  around.locator('summary, button[data-asks]', { hasText: copy.reports.fetch.open })

/** Allow this once, in `around`. */
export const allowButton = (around: Locator) =>
  around.getByRole('button', { name: copy.reports.fetch.once })

/** Always allow, in `around`. */
export const alwaysButton = (around: Locator) =>
  around.getByRole('button', { name: copy.reports.fetch.always })

/** Nevermind, in the ask. */
export const nevermindButton = (around: Locator) =>
  around.getByRole('button', { name: copy.reports.fetch.nevermind })

/** The ask that fills the popover, in `around`. */
export const askIn = (around: Locator) => around.locator('[data-ask]')

/** Fetch rates, then Allow this once, in `around`. */
export async function allowOnce(around: Locator) {
  await fetchThatAsks(around).click()
  await allowButton(around).click()
}

/** Fetch rates, then Always allow, in `around`. */
export async function allowAlways(around: Locator) {
  await fetchThatAsks(around).click()
  await alwaysButton(around).click()
}

/** The button that fetches without asking, with this computer looking rates up, in `around`. */
export const fetchButton = (around: Locator) =>
  around.getByRole('button', { name: copy.reports.fetch.open, exact: true })

/** Settings' Look up rates online switch, for a test to poll. */
export async function ratesSwitchIn(page: Page) {
  await goTo(page, 'Settings')
  return page.getByRole('switch', { name: copy.settings.rates })
}

/** The window's toast region, named so AccountPane's status outputs are not matched. */
export const toastIn = (page: Page) =>
  page.getByRole('status', { name: copy.app.toast.label, exact: true })
