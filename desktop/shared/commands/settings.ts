// What this machine's settings ask of main: its theme, its density, its rates and its updates.

import { z } from 'zod'
import { DENSITIES, type Density } from '../density'
import { THEME_CHOICES, type ThemeChoice } from '../theme/theme'

export const settingsInputs = {
  /** This machine's theme: never the ledger's. */
  'settings.theme.set': z.strictObject({ theme: z.enum(THEME_CHOICES) }),
  /** How tightly this machine sets the ledger: never the ledger's. */
  'settings.density.get': z.strictObject({}),
  'settings.density.set': z.strictObject({ density: z.enum(DENSITIES) }),
  /** Whether this machine looks rates up online: never the ledger's. */
  'settings.rates.get': z.strictObject({}),
  'settings.rates.set': z.strictObject({ on: z.boolean() }),
  /** Whether this machine checks for a newer version at launch: never the ledger's. */
  'settings.updates.get': z.strictObject({}),
  'settings.updates.set': z.strictObject({ on: z.boolean() }),
}

export interface SettingsValues {
  'settings.theme.set': { theme: ThemeChoice }
  'settings.density.get': { density: Density }
  'settings.density.set': { density: Density }
  'settings.rates.get': { on: boolean }
  'settings.rates.set': { on: boolean }
  'settings.updates.get': { on: boolean }
  'settings.updates.set': { on: boolean }
}
