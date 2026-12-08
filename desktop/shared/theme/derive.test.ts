import { describe, expect, test } from 'vitest'
import { INK, inkFailures, STEPS, stepFailures } from './contract'
import { backgroundFor, deriveTokens, RUNGS, schemesOf } from './derive'
import { hexToOklch, oklchToHex } from './oklch'
import { BUILTINS, type Theme } from './theme'

const LIGHT = BUILTINS['catppuccin-latte']
const DARK = BUILTINS['catppuccin-mocha']

// The built-ins' looks, pinned: Catppuccin's mauve on its cool neutral, in both flavours.
const LATTE_LIGHT = {
  '--color-sidebar': '#dbdee5',
  '--color-background': '#fafcff',
  '--color-band': '#eaeef5',
  '--color-selected': '#e7deff',
  '--color-rule': '#d9dce3',
  '--color-border': '#7d8086',
  '--color-bar': '#636975',
  '--color-muted': '#595c62',
  '--color-text': '#181b1f',
  '--color-accent': '#673dac',
  '--color-accent-cap': '#8f77c8',
  '--color-on-accent': '#fafcff',
  '--color-in': '#256c2c',
  '--color-error': '#ac312c',
  '--color-assets': '#215da5',
  '--color-liabilities': '#825100',
  '--color-expenses': '#913968',
  '--color-income': '#207029',
}

const MOCHA_DARK = {
  '--color-sidebar': '#0a0916',
  '--color-background': '#181826',
  '--color-band': '#232331',
  '--color-selected': '#352546',
  '--color-rule': '#2f2f3e',
  '--color-border': '#6f7081',
  '--color-bar': '#9494b9',
  '--color-muted': '#abacbf',
  '--color-text': '#eaebff',
  '--color-accent': '#c691ff',
  '--color-accent-cap': '#7a5da0',
  '--color-on-accent': '#111114',
  '--color-in': '#82c984',
  '--color-error': '#ff7f73',
  '--color-assets': '#85baff',
  '--color-liabilities': '#eca851',
  '--color-expenses': '#f594c3',
  '--color-income': '#80cd82',
}

describe('deriveTokens', () => {
  test('Catppuccin Latte comes out as the picked look', () => {
    expect(deriveTokens(LIGHT)).toMatchObject(LATTE_LIGHT)
  })

  test('Catppuccin Mocha comes out as the picked look', () => {
    expect(deriveTokens(DARK)).toMatchObject(MOCHA_DARK)
  })

  test.each([LIGHT, DARK])('$name puts each surface and ink on its rung', (theme) => {
    const tokens = deriveTokens(theme)
    const i = theme.scheme === 'light' ? 0 : 1
    for (const [rung, l] of Object.entries(RUNGS)) {
      const hex = tokens[`--color-${rung}`] as string
      // A byte of rounding moves lightness by well under this.
      expect(hexToOklch(hex).l, rung).toBeCloseTo(l[i], 2)
    }
  })

  test('the card is a third of the way from the background to the selection', () => {
    for (const theme of [LIGHT, DARK]) {
      const t = deriveTokens(theme)
      const [bg, card, sel] = ['background', 'card', 'selected'].map(
        (n) => hexToOklch(t[`--color-${n}`] as string).l,
      ) as [number, number, number]
      expect(card).toBeCloseTo(bg + (sel - bg) / 3, 2)
    }
  })

  test("a notice's surface is the error's tint, 7% over the background", () => {
    for (const theme of [LIGHT, DARK]) {
      const t = deriveTokens(theme)
      const [bg, notice, error] = ['background', 'notice', 'error'].map(
        (n) => hexToOklch(t[`--color-${n}`] as string).l,
      ) as [number, number, number]
      expect(notice).toBeCloseTo(bg + (error - bg) * 0.07, 2)
    }
  })

  test("each root's tag is its colour's tint, 14% over the background", () => {
    for (const theme of [LIGHT, DARK]) {
      const t = deriveTokens(theme)
      for (const root of ['assets', 'liabilities', 'expenses', 'income']) {
        const [bg, tint, ink] = ['background', `${root}-tint`, root].map(
          (n) => hexToOklch(t[`--color-${n}`] as string).l,
        ) as [number, number, number]
        expect(tint, root).toBeCloseTo(bg + (ink - bg) * 0.14, 2)
      }
    }
  })

  test('the cap is 70% of the way from the background to the accent in light', () => {
    const t = deriveTokens(LIGHT)
    const [bg, accent, cap] = ['background', 'accent', 'accent-cap'].map(
      (n) => hexToOklch(t[`--color-${n}`] as string).l,
    ) as [number, number, number]
    expect(cap).toBeCloseTo(bg + (accent - bg) * 0.7, 2)
  })

  test('the cap is 60% of the way from the background to the accent in dark', () => {
    const t = deriveTokens(DARK)
    const [bg, accent, cap] = ['background', 'accent', 'accent-cap'].map(
      (n) => hexToOklch(t[`--color-${n}`] as string).l,
    ) as [number, number, number]
    expect(cap).toBeCloseTo(bg + (accent - bg) * 0.6, 2)
  })

  test('the money and account colours are the same whatever the theme', () => {
    const other: Theme = { ...LIGHT, neutralHue: 250, accentHue: 300 }
    const fixed = ['in', 'error', 'assets', 'liabilities', 'expenses', 'income'].map(
      (n) => `--color-${n}`,
    )
    const pick = (p: Record<string, string>) => fixed.map((k) => p[k])
    expect(pick(deriveTokens(other))).toEqual(pick(deriveTokens(LIGHT)))
  })
})

describe('the built-ins keep the contract', () => {
  const schemes = schemesOf(LIGHT, DARK)

  test('every ink on every surface it sits on, in both schemes', () => {
    expect(inkFailures(schemes)).toEqual([])
  })

  test('every surface a real step from the background, alike in both schemes', () => {
    expect(stepFailures(schemes)).toEqual([])
  })

  test('inputs that fail are refused, naming the pair', () => {
    // The rungs pin lightness, so only a neutral at the schema's limit gets this close.
    const failing: Theme = { ...LIGHT, neutralHue: 350, neutralChroma: 0.1, accentHue: 355 }
    expect(inkFailures(schemesOf(failing, DARK))).toEqual([
      expect.objectContaining({ scheme: 'light', ink: '--color-income', on: '--color-sidebar' }),
    ])
  })

  test('a cap too near the background fails, naming the pair', () => {
    const light = { ...deriveTokens(LIGHT), '--color-accent-cap': '#b5a783' }
    expect(inkFailures({ light, dark: deriveTokens(DARK) })).toEqual([
      expect.objectContaining({
        scheme: 'light',
        ink: '--color-accent-cap',
        on: '--color-background',
      }),
    ])
  })

  test('muted text moved off its rung fails, naming the pair', () => {
    // No inputs can do this: muted's lightness is a rung, not an input.
    const light = {
      ...deriveTokens(LIGHT),
      '--color-muted': oklchToHex({ l: 0.6, c: 0.01, h: 264 }),
    }
    const failures = inkFailures({ light, dark: deriveTokens(DARK) })
    expect(failures).toContainEqual(
      expect.objectContaining({ scheme: 'light', ink: '--color-muted', on: '--color-sidebar' }),
    )
  })
})

test('the contract checks 108 pairs and 4 steps in each scheme', () => {
  expect([INK.length, STEPS.length]).toEqual([108, 4])
})

describe('backgroundFor', () => {
  const background = (name: 'catppuccin-latte' | 'catppuccin-mocha') =>
    deriveTokens(BUILTINS[name])['--color-background']

  test.each([
    ['catppuccin-latte', false, 'catppuccin-latte'],
    ['catppuccin-latte', true, 'catppuccin-latte'],
    ['catppuccin-mocha', false, 'catppuccin-mocha'],
    ['system', false, 'catppuccin-latte'],
    ['system', true, 'catppuccin-mocha'],
  ] as const)('%s, with the system dark %s, is %s', (choice, dark, shows) => {
    expect(backgroundFor(choice, dark)).toBe(background(shows))
  })
})
