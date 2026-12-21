// What only a packaged build can show: the shipped app loads its own pages and nothing else,
// and it carries the update feed electron-builder writes for it.

import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { describe, expect, onTestFinished, test } from 'vitest'
import { version } from '../package.json'
import { aHome, launch } from './app'

/** A page on this machine, standing in for anything that isn't the app. */
async function anotherPage(): Promise<string> {
  const server = createServer((_, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end('<!doctype html><title>Not the app</title><input name="amount">')
  })
  server.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

/** Where the package put a file, from the app's own folder: '..' is dist/. */
const besideApp = (...parts: string[]) => join(dirname(process.env.E2E_APP ?? ''), ...parts)

/** A file the package wrote, as its lines. */
const linesOf = (...parts: string[]) => readFileSync(besideApp(...parts), 'utf8').split('\n')

describe.runIf(process.env.E2E_APP)('a packaged build', () => {
  test('loads only its own pages, whatever the dev server variable says', async () => {
    const { page } = await launch(aHome(), { ELECTRON_RENDERER_URL: await anotherPage() })

    expect(page.url()).toMatch(/^app:\/\/have-fish\//)
    expect(await page.title()).not.toBe('Not the app')
  })

  test('writes latest-linux.yml for its version', () => {
    expect(linesOf('..', 'latest-linux.yml')).toContain(`version: ${version}`)
  })

  test('names an AppImage in dist/ as the update', () => {
    const named = linesOf('..', 'latest-linux.yml').find((line) => line.startsWith('path: '))
    const rest = named?.slice('path: '.length) ?? ''

    expect(rest).toMatch(/\.AppImage$/)
    expect(existsSync(besideApp('..', rest))).toBe(true)
  })

  test('carries the GitHub feed an updater reads', () => {
    expect(linesOf('resources', 'app-update.yml')).toEqual(
      expect.arrayContaining(['provider: github', 'owner: lesterhan', 'repo: have-fish']),
    )
  })
})
