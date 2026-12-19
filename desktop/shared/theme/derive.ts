// Every colour token, derived from a theme's inputs. Each sits on a fixed rung of OKLCH lightness
// per scheme, so a theme changes the colours and never the hierarchy (DESIGN.md, "Themes").

import { present } from '../present'
import type { Palette, Scheme } from './contract'
import { hexToOklch, type Oklch, oklchToHex } from './oklch'
import { BUILTINS, FOR_SCHEME, type Theme, type ThemeChoice } from './theme'

/** The accent's chroma, and the selection's: constants, not inputs. */
const ACCENT_CHROMA = 0.17
const SELECTION_CHROMA = 0.06

/** Lightness of each themed token, light / dark. */
export const RUNGS = {
  sidebar: [0.9, 0.15],
  background: [0.99, 0.215],
  band: [0.948, 0.262],
  selected: [0.918, 0.3],
  rule: [0.895, 0.312],
  border: [0.6, 0.55],
  bar: [0.52, 0.68],
  muted: [0.475, 0.75],
  text: [0.22, 0.945],
  accent: [0.47, 0.75],
  // A primary button under the pointer: a step lighter, as `brightness(1.1)` was.
  'accent-hover': [0.505, 0.775],
  'on-accent': [0.99, 0.18],
} as const satisfies Record<string, readonly [number, number]>

type Fixed = { hue: number; chroma: number; l: readonly [number, number] }

const ROOT = { chroma: 0.13, l: [0.48, 0.78] } as const

/** How much of the background a glass surface keeps; the blur behind it does the rest. */
const GLASS_OPACITY = 0.35

/** A band's tint on glass: the sidebar, the darkest neutral in both schemes, at half. */
const GLASS_BAND_OPACITY = 0.5

/** Glass's edge: in light the border, so white glass shows where it ends; in dark, white. */
const GLASS_EDGE_OPACITY = [0.4, 0.14] as const

/** Glass's shine along its top, white: brighter in dark, as light glinting off its edge. */
const GLASS_SHINE_OPACITY = [0.7, 0.4] as const

/** Money and the kinds of account aren't themed. A spend has no colour, so money out has none. */
const FIXED = {
  in: { hue: 145, chroma: 0.12, l: [0.47, 0.77] },
  error: { hue: 27, chroma: 0.16, l: [0.5, 0.74] },
  assets: { hue: 255, ...ROOT },
  liabilities: { hue: 70, ...ROOT },
  expenses: { hue: 350, ...ROOT },
  income: { hue: 145, ...ROOT },
  // What is still to fix, a guess or a gap: orange, apart from the error's red.
  caution: { hue: 55, chroma: 0.15, l: [0.56, 0.76] },
} as const satisfies Record<string, Fixed>

/** The theme's tokens for its own scheme, each a `#rrggbb`. */
export function deriveTokens(theme: Theme): Palette {
  const { scheme, neutralHue, neutralChroma, accentHue } = theme
  const at = (rung: keyof typeof RUNGS) => RUNGS[rung][scheme === 'light' ? 0 : 1]
  const neutral = (rung: keyof typeof RUNGS, chroma = neutralChroma): Oklch => ({
    l: at(rung),
    c: chroma,
    h: neutralHue,
  })

  const colours: Record<string, Oklch> = {
    sidebar: neutral('sidebar'),
    // At 60% in light, so it reads off-white rather than cream.
    background: neutral('background', scheme === 'light' ? neutralChroma * 0.6 : neutralChroma),
    band: neutral('band'),
    selected: { l: at('selected'), c: SELECTION_CHROMA, h: accentHue },
    rule: neutral('rule'),
    border: neutral('border'),
    bar: neutral('bar', neutralChroma * 2),
    muted: neutral('muted'),
    text: neutral('text'),
    accent: { l: at('accent'), c: ACCENT_CHROMA, h: accentHue },
    'accent-hover': { l: at('accent-hover'), c: ACCENT_CHROMA, h: accentHue },
    'on-accent': neutral('on-accent', 0.005),
  }
  for (const [name, { hue, chroma, l }] of Object.entries(FIXED)) {
    colours[name] = { l: l[scheme === 'light' ? 0 : 1], c: chroma, h: hue }
  }
  const background = present(colours.background, 'colours.background')
  // The selection's tint at a third over the background: a details card, lifted with its row.
  colours.card = mix(background, present(colours.selected, 'colours.selected'), 1 / 3)
  // A notice's surface: the error's tint, faint, so its words stay text on a near-background.
  colours.notice = mix(background, present(colours.error, 'colours.error'), 0.07)
  // What is still to fix: the caution's tint, as a root's, for the surface it marks.
  colours['caution-tint'] = mix(background, present(colours.caution, 'colours.caution'), 0.24)
  // A path's tag: its root's tint, with the root's initial on it in the root's colour.
  for (const root of ['assets', 'liabilities', 'expenses', 'income']) {
    colours[`${root}-tint`] = mix(background, present(colours[root], 'colours[root]'), 0.14)
  }
  // The chosen tab's cap: the accent over the background, 70% in light and 60% in dark,
  // mixed as shown, since the accent's OKLCH is past sRGB and a raw mix comes out louder.
  const capShare = scheme === 'light' ? 0.7 : 0.6
  const shown = hexToOklch(oklchToHex(present(colours.accent, 'colours.accent')))
  colours['accent-cap'] = mix(background, shown, capShare)

  const tokens: Record<string, string> = Object.fromEntries(
    Object.entries(colours).map(([name, colour]) => [`--color-${name}`, oklchToHex(colour)]),
  )
  // Glass: the background, see-through, for a layer that floats over the window; and a band's
  // darker tint on it.
  const alpha = (opacity: number) =>
    Math.round(opacity * 255)
      .toString(16)
      .padStart(2, '0')
  // In light it's the band's grey, not the background's white, so it shows over a white window.
  const glassUnder = scheme === 'light' ? tokens['--color-band'] : tokens['--color-background']
  tokens['--color-glass'] = `${glassUnder}${alpha(GLASS_OPACITY)}`
  tokens['--color-glass-band'] = `${tokens['--color-sidebar']}${alpha(GLASS_BAND_OPACITY)}`
  const white = oklchToHex({ l: 1, c: 0, h: 0 })
  const shine = `${white}${alpha(GLASS_SHINE_OPACITY[scheme === 'light' ? 0 : 1])}`
  tokens['--color-glass-shine'] = shine
  tokens['--color-glass-edge'] =
    scheme === 'light'
      ? `${tokens['--color-border']}${alpha(GLASS_EDGE_OPACITY[0])}`
      : `${white}${alpha(GLASS_EDGE_OPACITY[1])}`
  return tokens
}

/** `t` of the way from `a` to `b`, in OKLab: the even way to lay one colour over another. */
function mix(a: Oklch, b: Oklch, t: number): Oklch {
  const lab = ({ l, c, h }: Oklch) => {
    const r = (h * Math.PI) / 180
    return [l, c * Math.cos(r), c * Math.sin(r)] as const
  }
  const [la, aa, ba] = lab(a)
  const [lb, ab, bb] = lab(b)
  const [l, x, y] = [la + (lb - la) * t, aa + (ab - aa) * t, ba + (bb - ba) * t]
  return { l, c: Math.hypot(x, y), h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360 }
}

/** Both schemes from a light and a dark theme, as the contract checks them. */
export function schemesOf(light: Theme, dark: Theme): Record<Scheme, Palette> {
  return { light: deriveTokens(light), dark: deriveTokens(dark) }
}

/** The window's own background before the page paints: what the stylesheet will show. */
export function backgroundFor(choice: ThemeChoice, systemDark: boolean): string {
  const scheme = choice === 'system' ? (systemDark ? 'dark' : 'light') : BUILTINS[choice].scheme
  const tokens = deriveTokens(BUILTINS[FOR_SCHEME[scheme]])
  return present(tokens['--color-background'], '--color-background')
}
