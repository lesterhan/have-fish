// The words of a row asked whether it is a transfer the ledger holds.

export const joins = {
  label: 'Is it a transfer you have?',
  row: (description: string, day: string, amount: string) =>
    `Is ${amount} on ${day}, “${description}”, a transfer you have`,
  choose: 'Choose',
  // The day first, so a picker cut short in a narrow window still shows it (see #852).
  from: (name: string, day: string) => `${day}, from ${name}`,
  to: (name: string, day: string) => `${day}, to ${name}`,
  again: (words: string, n: number) => `${words} (${n})`,
  another: 'another account',
  none: 'No, a row of its own',
  twiceIn: (account: string, amount: string, from: string | null) =>
    `Then ${account} holds ${amount} twice: once from ${from === null ? 'the transfer' : `${from}’s transfer`}, once from this row`,
  twiceOut: (account: string, amount: string, to: string | null) =>
    `Then ${amount} leaves ${account} twice: once in the transfer${to === null ? '' : ` to ${to}`}, once in this row`,
  twicePaid: (account: string, amount: string, from: string | null) =>
    `Then ${account} is paid ${amount} twice: once by ${from === null ? 'the transfer' : `${from}’s transfer`}, once by this row`,
  twiceCharged: (account: string, amount: string, to: string | null) =>
    `Then ${account} is charged ${amount} twice: once in the transfer${to === null ? '' : ` to ${to}`}, once in this row`,
  missing: (from: string, amount: string, to: string, day: string, account: string) =>
    `${from}’s transfer of ${amount} to ${to} on ${day} has no row in this file. If the file shows it as another amount, ${account} counts it twice.`,
  waiting: (rows: number) =>
    rows === 1 ? '1 row may be a transfer' : `${rows} rows may be transfers`,
  first: 'Go to the first',
  changed: 'The ledger changed while you answered, so the rows ask again',
}
