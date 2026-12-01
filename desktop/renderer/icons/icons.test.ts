// The icons ship inside the app as plain SVG files, Tabler's outline icons under its MIT licence,
// which travels with them in `public/licenses/`. Each is one drawing in currentColor, so a mask
// can paint it in the ink around it, and none names anything outside itself. Reads files, so
// this runs on Node; `tsconfig.json` checks it.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

const ICONS = import.meta.dirname
const LICENCE = join(ICONS, '..', 'public', 'licenses', 'tabler-icons.txt')
const names = readdirSync(ICONS).filter((f) => f.endsWith('.svg'))

describe('the bundled icons', () => {
  test('are here', () => {
    expect(names.length).toBeGreaterThan(0)
  })

  test("ship Tabler's licence", () => {
    const licence = readFileSync(LICENCE, 'utf8')
    expect(licence).toContain('MIT License')
    expect(licence).toContain('Paweł Kuna')
  })

  test.each(names)('%s is a self-contained drawing', (name) => {
    const svg = readFileSync(join(ICONS, name), 'utf8')
    expect(svg.trimStart().startsWith('<svg')).toBe(true)
    expect(svg).not.toMatch(/<script|<foreignObject|<image|<use\b|\bon[a-z]+=/i)
    // The only URL an icon may hold is the SVG namespace it declares.
    const urls = [...svg.matchAll(/(?:https?:)?\/\/[^\s"')]+/g)].map((m) => m[0])
    expect(urls.every((u) => /^http:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink)$/.test(u))).toBe(true)
  })

  test.each(names)('%s is named in lower-case words', (name) => {
    expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\.svg$/)
  })
})
