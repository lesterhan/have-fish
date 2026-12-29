// Test-only: the note's joined transfer as the Ledger lists it, for the window's tests.

import type { ListedJoin, ListedTransaction } from '../../shared/commands'

/** The note's joined transfer W, with the rows joined into it; one entry per bank row. */
export function aJoinedTransfer(
  joined: ListedJoin[] = [{ path: 'assets:bank:chequing', date: '2026-07-06' }],
): ListedTransaction {
  return {
    id: 'w',
    date: '2026-07-03',
    description: 'To L. Example chequing',
    shape: 'transfer',
    amounts: [{ amount: '500.00', currency: 'CAD' }],
    simple: { amount: '500.00', currency: 'CAD' },
    from: 'wise:cad',
    to: 'bank:chequing',
    fromPath: 'assets:wise:cad',
    toPath: 'assets:bank:chequing',
    legs: [
      { amount: '-500.00', currency: 'CAD', path: 'assets:wise:cad' },
      { amount: '500.00', currency: 'CAD', path: 'assets:bank:chequing' },
    ],
    origin: { source: 'import', at: 0, here: true, file: 'wise.csv', line: 14 },
    joined,
  }
}

/** `t` without its joined rows. */
export function unjoined(t: ListedTransaction): ListedTransaction {
  const { joined: _joined, ...rest } = t
  return rest
}
