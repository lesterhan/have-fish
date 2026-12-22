// The shared builders of both documents tests: their ids and origins.

export const A = '328e988b-cc8e-4a4d-98be-c0fddad78b20'
export const C = 'e795ff15-ce02-4abb-9642-928b57bca6f3'
export const UUID = '8a7283de-26e1-485d-8aef-414f2e2bfdf1'

export const MADE = { createdAt: Date.UTC(2026, 9, 28, 9), deviceId: 'a1b2c3d4e5f60718' }
export const MANUAL = { source: 'manual', ...MADE } as const
export const SYSTEM = { source: 'system', ...MADE } as const
export const IMPORTED = {
  source: 'import',
  ...MADE,
  file: 'td-oct.csv',
  line: 15,
  text: 'Alp**Mannerswudaokou',
  importId: C,
} as const
