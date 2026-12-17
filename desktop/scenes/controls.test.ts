// The bench's rules. Some read DESIGN.md, tokens.css or main/window.ts, so this runs on Node;
// `tsconfig.json` checks it.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { NARROW } from '../renderer/narrow'
import { DENSITIES } from '../shared/density'
import { readTheme } from '../shared/theme/css'
import { BUILTINS } from '../shared/theme/theme'
import {
  type Bench,
  BOTH_NOTE,
  benchOf,
  CONTROLS,
  chosen,
  DENSITY_STEPS,
  densityFor,
  densityLabel,
  framesOf,
  MINIMUM_WIDTH,
  noteOf,
  remOf,
  rootStyleOf,
  SHEET_FRAME,
  SHOWN,
  searchOf,
  WIDTHS,
  widthOf,
} from './controls'
import { BUILT_IN_LAB, type Lab } from './lab'
import { SCENES, type Scene, SHEETS, sceneNamed } from './scenes'

const DESKTOP = join(import.meta.dirname, '..')
const read = (file: string) => readFileSync(join(DESKTOP, file), 'utf8')

const DEFAULTS: Bench = { scene: 'ledger/year', density: 'regular', width: 'full', shown: 'light' }

const named = (name: string): Scene => {
  const scene = sceneNamed(name)
  if (scene === null) throw new Error(`no scene ${name}`)
  return scene
}

describe('benchOf reads the bench from its address', () => {
  test('a full address is the view it names', () => {
    expect(benchOf('?scene=ledger%2Fyear&density=compact&width=narrow&shown=dark')).toEqual({
      scene: 'ledger/year',
      density: 'compact',
      width: 'narrow',
      shown: 'dark',
    })
  })

  test('an empty address is the defaults', () => {
    expect(benchOf('')).toEqual(DEFAULTS)
    expect(benchOf('?')).toEqual(DEFAULTS)
  })

  test('a field it cannot read falls to its default alone', () => {
    expect(benchOf('?scene=nope&density=huge&width=wide&shown=sepia')).toEqual(DEFAULTS)
    expect(benchOf('?scene=reports%2Fyear&width=wide')).toEqual({
      scene: 'reports/year',
      density: 'regular',
      width: 'full',
      shown: 'light',
    })
  })

  test('a scene keeps its own density until the address names another', () => {
    expect(benchOf('?scene=ledger%2Fcompact').density).toBe('compact')
    expect(benchOf('?scene=ledger%2Fcompact&density=large').density).toBe('large')
  })
})

describe('searchOf writes the bench into an address', () => {
  test('every bench reads back as itself', () => {
    const ends = [SCENES[0], SCENES.at(-1)].map((scene) => scene?.name ?? '')
    const benches = ends.flatMap((scene) =>
      DENSITIES.flatMap((density) =>
        WIDTHS.flatMap((width) => SHOWN.map((shown) => ({ scene, density, width, shown }))),
      ),
    )
    expect(benches).toHaveLength(72)
    for (const bench of benches) expect(benchOf(searchOf(bench))).toEqual(bench)
    expect(
      searchOf({ scene: 'ledger/year', density: 'compact', width: 'narrow', shown: 'dark' }),
    ).toBe('?scene=ledger%2Fyear&density=compact&width=narrow&shown=dark')
  })
})

describe('framesOf frames the scene once per theme shown', () => {
  test('dark at the narrow width is one dark frame 704px wide', () => {
    expect(
      framesOf(
        { scene: 'ledger/year', density: 'compact', width: 'narrow', shown: 'dark' },
        BUILT_IN_LAB,
      ),
    ).toEqual([
      {
        src: './?scene=ledger%2Fyear&density=compact',
        theme: BUILTINS['catppuccin-mocha'],
        width: 704,
        height: null,
        caption: null,
      },
    ])
  })

  test('both is the scene light, then dark, sharing the width', () => {
    const frames = framesOf(
      { scene: 'ledger/year', density: 'regular', width: 'full', shown: 'both' },
      BUILT_IN_LAB,
    )
    expect(frames).toHaveLength(2)
    for (const frame of frames) {
      expect(frame.src).toBe('./?scene=ledger%2Fyear&density=regular')
      expect(frame.width).toBeNull()
    }
    expect(frames[0]?.theme).toEqual(BUILTINS['catppuccin-latte'])
    expect(frames[1]?.theme).toEqual(BUILTINS['catppuccin-mocha'])
  })

  test('light at the minimum width is one light frame 360px wide', () => {
    expect(
      framesOf(
        { scene: 'accounts/year', density: 'large', width: 'minimum', shown: 'light' },
        BUILT_IN_LAB,
      ),
    ).toEqual([
      {
        src: './?scene=accounts%2Fyear&density=large',
        theme: BUILTINS['catppuccin-latte'],
        width: 360,
        height: null,
        caption: null,
      },
    ])
  })

  test("each frame holds the lab's theme for its scheme", () => {
    const lab: Lab = {
      light: { ...BUILT_IN_LAB.light, neutralHue: 200, neutralChroma: 0.03, accentHue: 300 },
      dark: { ...BUILT_IN_LAB.dark, accentHue: 120 },
    }
    const both: Bench = { scene: 'ledger/year', density: 'regular', width: 'full', shown: 'both' }
    const frames = framesOf(both, lab)
    expect(frames).toHaveLength(2)
    expect(frames[0]?.theme).toEqual(lab.light)
    expect(frames[1]?.theme).toEqual(lab.dark)
    const dark = framesOf({ ...both, shown: 'dark' }, lab)
    expect(dark).toHaveLength(1)
    expect(dark[0]?.theme).toEqual(lab.dark)
  })
})

describe('widthOf', () => {
  test("full shares the bench, narrow is the narrow layout's widest, minimum the window's", () => {
    expect(widthOf('full')).toBeNull()
    expect(NARROW).toBe('(max-width: 44rem)')
    expect(widthOf('narrow')).toBe(704)
    expect(widthOf('minimum')).toBe(360)
  })

  test("the minimum is the window's own minWidth", () => {
    const minWidth = /^\s*minWidth: (\d+),$/m.exec(read('main/window.ts'))?.[1]
    expect(minWidth).toBe(String(MINIMUM_WIDTH))
  })
})

describe('remOf', () => {
  test("reads a media query's rem, and throws naming a query that has none", () => {
    expect(remOf('(max-width: 44rem)')).toBe(44)
    expect(() => remOf('(max-width: 700px)')).toThrow('(max-width: 700px)')
  })
})

describe('chosen', () => {
  const start: Bench = { scene: 'ledger/year', density: 'large', width: 'narrow', shown: 'dark' }

  test('a scene with a density of its own opens at it', () => {
    expect(chosen(start, 'scene', 'ledger/compact')).toEqual({
      ...start,
      scene: 'ledger/compact',
      density: 'compact',
    })
  })

  test('a scene without one keeps the density the bench has', () => {
    expect(chosen(start, 'scene', 'reports/year')).toEqual({ ...start, scene: 'reports/year' })
  })

  test('any other control changes only itself', () => {
    expect(chosen(start, 'density', 'compact')).toEqual({ ...start, density: 'compact' })
    expect(chosen(start, 'width', 'full')).toEqual({ ...start, width: 'full' })
    expect(chosen(start, 'shown', 'both')).toEqual({ ...start, shown: 'both' })
  })
})

describe('rootStyleOf', () => {
  test("paints a built-in's scheme and exactly tokens.css's colours for it", () => {
    const tokens = readTheme(read('renderer/tokens.css'))
    expect(Object.keys(tokens.dark).length).toBeGreaterThan(20)
    expect(Object.keys(tokens.light).length).toBeGreaterThan(20)

    const { 'color-scheme': dark, ...darkColours } = rootStyleOf(BUILTINS['catppuccin-mocha'])
    expect(dark).toBe('dark')
    expect(darkColours).toEqual(tokens.dark)

    const { 'color-scheme': light, ...lightColours } = rootStyleOf(BUILTINS['catppuccin-latte'])
    expect(light).toBe('light')
    expect(lightColours).toEqual(tokens.light)
  })
})

describe('the density labels', () => {
  test("each density's row and base type are DESIGN.md's", () => {
    const design = readFileSync(join(DESKTOP, '..', 'DESIGN.md'), 'utf8')
    expect(design).toContain('### Space and density')
    const names = {
      compact: 'Compact',
      regular: 'Regular \\(default\\)',
      comfortable: 'Comfortable',
      large: 'Large',
    }
    for (const density of DENSITIES) {
      const { row, type } = DENSITY_STEPS[density]
      const line = new RegExp(
        `^\\| ${names[density]} \\| ${row}px \\| \\d+px \\| ${type}px \\|$`,
        'm',
      )
      expect(design, density).toMatch(line)
    }
  })

  test('say the row and the type', () => {
    expect(densityLabel('compact')).toBe('Compact · 30px rows · 13px type')
    expect(densityLabel('regular')).toBe('Regular · 33px rows · 14px type')
    expect(densityLabel('large')).toBe('Large · 46px rows · 16px type')
  })
})

describe('the bar', () => {
  test('holds the four controls in order, each with every value of its list', () => {
    const values = (key: string) =>
      CONTROLS.find((control) => control.key === key)?.choices.map((choice) => choice.value)
    expect(CONTROLS.map((control) => control.key)).toEqual(['scene', 'density', 'width', 'shown'])
    expect(values('scene')).toEqual([...SHEETS, ...SCENES].map((one) => one.name))
    expect(values('density')).toEqual([...DENSITIES])
    expect(values('width')).toEqual([...WIDTHS])
    expect(values('shown')).toEqual([...SHOWN])
  })

  test('the width choices say the widths they set', () => {
    const labels = CONTROLS.find((control) => control.key === 'width')?.choices.map((c) => c.label)
    expect(labels).toEqual(['Full', 'Narrow, 44rem', 'Minimum, 360px'])
  })
})

describe('noteOf', () => {
  test('says a page has one focus when Both is chosen, and nothing for one theme', () => {
    const bench: Bench = {
      scene: 'ledger/palette',
      density: 'regular',
      width: 'full',
      shown: 'both',
    }
    expect(noteOf(bench)).toBe(BOTH_NOTE)
    expect(noteOf({ ...bench, shown: 'light' })).toBeNull()
    expect(noteOf({ ...bench, shown: 'dark' })).toBeNull()
  })
})

describe('densityFor', () => {
  test("a density asked for stands over the scene's own, and nothing else does", () => {
    expect(densityFor(named('ledger/compact'), 'large')).toBe('large')
    expect(densityFor(named('ledger/compact'), null)).toBe('compact')
    expect(densityFor(named('ledger/compact'), 'huge')).toBe('compact')
    expect(densityFor(named('ledger/year'), null)).toBeUndefined()
    expect(densityFor(named('ledger/year'), 'compact')).toBe('compact')
  })
})

describe('a sheet frames each of its scenes, once per theme shown', () => {
  test('every scene a sheet names is a scene', () => {
    for (const sheet of SHEETS)
      for (const name of sheet.scenes) expect(sceneNamed(name)).not.toBeNull()
  })

  test('the address names a sheet as it does a scene, and reads back', () => {
    const bench: Bench = { ...DEFAULTS, scene: 'sheet/rates-pages' }
    expect(benchOf(searchOf(bench))).toEqual(bench)
  })

  test('both themes put light then dark of each scene, captioned, at the sheet width', () => {
    const frames = framesOf(
      { scene: 'sheet/rates-pages', density: 'regular', width: 'full', shown: 'both' },
      BUILT_IN_LAB,
    )
    const sheet = SHEETS.find((one) => one.name === 'sheet/rates-pages')
    expect(frames).toHaveLength((sheet?.scenes.length ?? 0) * 2)
    expect(frames[0]).toEqual({
      src: './?scene=reports%2Frates-borrowed&density=regular',
      theme: BUILT_IN_LAB.light,
      width: SHEET_FRAME.width,
      height: SHEET_FRAME.height,
      caption: 'reports/rates-borrowed · light',
    })
    expect(frames[1]?.caption).toBe('reports/rates-borrowed · dark')
  })

  test('a width the bar names holds for each frame', () => {
    const frames = framesOf(
      { scene: 'sheet/rates-pages', density: 'regular', width: 'minimum', shown: 'light' },
      BUILT_IN_LAB,
    )
    for (const frame of frames) expect(frame.width).toBe(MINIMUM_WIDTH)
  })
})
