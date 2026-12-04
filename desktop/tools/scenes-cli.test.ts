// The impure half's own tests: the server a shot loads from, and what a launch says when it
// finds no browser. Neither needs a browser to run.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { launch, pixelsDifferent, serve } from './scenes-cli'

const REPO = join(import.meta.dirname, '..', '..')

describe('serve', () => {
  test('answers a missing file 404 and goes on serving', async () => {
    const root = mkdtempSync(join(tmpdir(), 'have-fish-serve-'))
    writeFileSync(join(root, 'index.html'), '<p>a page</p>')
    const server = await serve(root)
    try {
      // A browser asks for this on every page, and a 200 already sent would end the server.
      expect((await fetch(`${server.url}/favicon.ico`)).status).toBe(404)
      const page = await fetch(`${server.url}/`)
      expect(page.status).toBe(200)
      expect(await page.text()).toBe('<p>a page</p>')
    } finally {
      await server.close()
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('launch', () => {
  test('with no browser it can find, says which it tried and answers null', async () => {
    const said: string[] = []
    const error = console.error
    console.error = (...lines: unknown[]) => said.push(lines.map(String).join(' '))
    try {
      const found = await launch([
        { name: 'Nowhere', options: { executablePath: '/no/such/browser' } },
      ])
      expect(found).toBeNull()
    } finally {
      console.error = error
    }
    expect(said.join('\n')).toContain('Nowhere')
  })
})

// Two runs can draw an edge's antialiasing a colour step apart; that is no change. See #731.
describe.skipIf(spawnSync('compare', ['-version']).status !== 0)('pixelsDifferent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'have-fish-compare-'))
  const png = (name: string, colour: string) => {
    const file = join(dir, name)
    const made = spawnSync('convert', ['-size', '4x4', `xc:${colour}`, `PNG24:${file}`])
    expect(made.status).toBe(0)
    return file
  }

  test('counts no pixel a colour step apart', () => {
    const a = png('a.png', 'rgb(137,140,146)')
    const b = png('b.png', 'rgb(136,140,145)')
    expect(pixelsDifferent(a, b, join(dir, 'ab.png'))).toBe(0)
  })

  test('counts a change that can be seen', () => {
    const a = png('c.png', 'rgb(137,140,146)')
    const b = png('d.png', 'rgb(120,140,146)')
    // ImageMagick 7.1.2 counts a fraction of a pixel where older ones count 16: either is a change.
    expect(pixelsDifferent(a, b, join(dir, 'cd.png'))).toBeGreaterThan(0)
  })
})

describe('CI', () => {
  test('installs the compare the diff needs, beside xdotool', () => {
    const ci = readFileSync(join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8')
    expect(ci).toContain('xdotool imagemagick')
  })
})
