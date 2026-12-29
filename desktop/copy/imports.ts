// The words on the Import place: a statement dropped, its columns mapped, its rows shown
// and written, and the imports listed.

import type { ImportWritten } from '../shared/commands'

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`
}

/** Shortens a row's description quoted as an example. */
function clipped(text: string): string {
  const chars = [...text]
  return chars.length <= 24 ? text : `${chars.slice(0, 23).join('')}…`
}

/** The lines to cut, by whole rows until at least three show, then how many lines more. */
function lineWords(rows: readonly (readonly number[])[]): string {
  const all = rows.flat()
  if (all.length === 1) return `line ${all[0]}`
  const shown: number[] = []
  for (const row of rows) {
    if (shown.length >= 3) break
    shown.push(...row)
  }
  const more = all.length - shown.length
  return `lines ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

export const imports = {
  title: 'Import',
  drop: {
    prompt: 'Drop a bank statement',
    notCsv: (file: string) => `${file} isn’t a CSV`,
    encoding: (file: string) => `${file} isn’t saved as UTF-8, so its letters can’t be read`,
    empty: (file: string) => `${file} has no rows under its header`,
    tooFew: (file: string) =>
      `${file} needs a column each for the date, the amount and the description`,
    repeated: (file: string, name: string) => `${file} has two columns named “${name}”`,
    quote: (file: string, line: number) => `${file}: the quotes on line ${line} don’t match up`,
    ragged: (file: string, line: number, cells: number, columns: number) =>
      `${file}: line ${line} has ${cells} cells, and its header ${columns}`,
  },
  account: {
    label: 'Into',
    choose: 'Choose an account',
    none: 'Add an account that holds one currency, in Accounts, to import into it',
  },
  to: {
    label: 'Each currency’s account',
    row: (currency: string) => `${currency} into`,
    noAccount: (currency: string) => `No account holds ${currency} yet. Add one with Add account`,
    picksStay: ', and what you picked here stays',
    suggested: (currency: string) => `Suggested: the one ${currency} account beside Into`,
  },
  yes: 'Yes, that’s right',
  waits: {
    accounts: (currencies: readonly string[]) =>
      currencies.length === 1
        ? `${currencies[0] ?? ''} needs an account before anything is imported`
        : `${joinNames(currencies)} need an account before anything is imported`,
    side: (out: boolean, rows: number) =>
      `${rows === 1 ? 'The one row' : 'Every row'} would be ${out ? 'money out' : 'money in'}. Is that right?`,
    mostlyIn: (rows: number, of: number, description: string, amount: string) =>
      `${rows} of ${of} rows would be money in, like ${
        description === '' ? amount : `${clipped(description)} ${amount}`
      }. Is that right?`,
    word: (word: string, rows: number, more: number) => {
      const count = rows === 1 ? '1 row' : `${rows} rows`
      const head =
        word === ''
          ? `${count} ${rows === 1 ? 'has' : 'have'} no word for money in or out`
          : `${count} ${rows === 1 ? 'says' : 'say'} “${word}”, which isn’t money in or out yet`
      if (more === 0) return head
      return `${head}. ${more === 1 ? '1 more word waits' : `${more} more words wait`} after it`
    },
    noMoney: (word: string, rows: number) =>
      word === ''
        ? rows === 1
          ? 'It moved no money'
          : 'They moved no money'
        : `“${word}” moved no money`,
  },
  accounts: (names: readonly string[]) => joinNames(names),
  stops: (rows: readonly (readonly number[])[]) =>
    rows.flat().length === 1
      ? `Can’t import: cut ${lineWords(rows)}; add it by hand`
      : `Can’t import: cut ${lineWords(rows)}; add by hand`,
  kept: {
    into: (accounts: string) => `Set up as last time, into ${accounts}`,
    which: (accounts: readonly string[]) =>
      `Set up as last time for ${joinNames(accounts)}; pick one in Into`,
    gone: 'Set up as last time; its account is gone, so pick one in Into',
    fresh: (label: string, words: readonly string[]) =>
      `${label} has ${words.length === 1 ? 'a word' : 'words'} not seen before: ${joinNames(
        words.length > 3 ? [...words.slice(0, 3), `${words.length - 3} more`] : words,
      )}`,
    renamed: (labels: readonly string[]) =>
      `Pick ${joinNames(labels)} again: ${labels.length === 1 ? 'its column has a new name' : 'their columns have new names'}`,
  },
  list: {
    label: 'Imports',
    left: (n: number) => `${n} left to sort`,
    sorted: 'nothing left to sort',
    finished: 'finished',
    noAccount: 'an account not here yet',
    open: 'Open',
  },
  opened: {
    label: 'Left to sort',
    card: 'The row picked',
    empty: 'Nothing left to sort',
    line: (account: string, left: string) => `${account} · ${left}`,
  },
  columns: {
    date: 'Date',
    amount: 'Amount',
    description: 'Description',
    currency: 'Currency',
    direction: 'In or out',
    choose: 'Choose a column',
    noCurrency: 'None, every row is in the account’s currency',
    paid: 'Target amount',
    noPaid: 'None, no row has a target amount',
    paidIn: 'Target currency',
    noPaidIn: 'None, so Target amount isn’t read',
    noDirection: 'None, each amount has its own sign',
    status: 'Status',
    noStatus: 'None, every row is read',
    fee: 'Fee',
    noFee: 'None, no fee is read',
    feeIn: 'Fee in',
    noFeeIn: 'None, every fee is in the account’s currency',
    usedBy: (column: string, by: string) =>
      column.trim().toLowerCase() === by.toLowerCase() ? column : `${column}, used by ${by}`,
  },
  setup: {
    next: 'Next',
    back: 'Back',
    esc: 'Esc',
    see: 'See the rows',
    missing: (labels: readonly string[]) => `Still to pick: ${joinNames(labels)}`,
    allHeld: (held: string) => `Every row is in ${held}, with no fees`,
    rest: 'Read no fees and nothing paid in another currency',
    notOffered: (column: string, codes: readonly string[], held: string) =>
      `“${column}” holds ${joinNames(codes)}, so I can’t tell every row is in ${held}`,
    everyRow: 'Every row counts',
    word: (word: string) => `“${word}”`,
    steps: {
      basics: 'The basics',
      direction: 'Money in and out',
      currencies: 'Other currencies and fees',
      status: 'Which rows count',
      accounts: 'An account for each currency',
      title: (at: number, of: number, name: string) => `Step ${at} of ${of}: ${name}`,
    },
  },
  moves: {
    row: (description: string, day: string, amount: string) =>
      `Where ${amount} on ${day}, “${description}”, went`,
    waiting: (moves: number) =>
      moves === 1 ? 'Say where 1 move went' : `Say where ${moves} moves went`,
    unread: (moves: number) => (moves === 1 ? 'Can’t place 1 move' : `Can’t place ${moves} moves`),
    first: 'Go to the first',
    wentTo: 'Went to',
    noOther: (currency: string) =>
      `No other account holds ${currency} yet. Add one with Add account`,
  },
  joins: {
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
    waiting: (rows: number) =>
      rows === 1 ? '1 row may be a transfer' : `${rows} rows may be transfers`,
    first: 'Go to the first',
    changed: 'The ledger changed while you answered, so the rows ask again',
  },
  rows: {
    into: (accounts: string) => `Into ${accounts}`,
    suggested: (lines: readonly { currency: string; name: string }[]) =>
      `Suggested: ${joinNames(lines.map((line) => `${line.currency} into ${line.name}`))}`,
    change: 'Change setup',
    goTo: (label: string) => `Go to ${label}`,
    again: 'Try again',
  },
  direction: {
    out: 'Money out is',
    in: 'Money in is',
    choose: 'Choose a word',
    rest: (word: string) => `${word} is money in`,
    move: 'A move is',
    noMove: 'None, no row is a move',
  },
  status: {
    choose: 'Choose',
    through: 'Went through',
    out: 'Didn’t go through',
    more: (column: string, max: number) =>
      `“${column}” holds more than ${max} words, too many to sort`,
  },
  fee: {
    label: 'The fee is',
    choose: 'Choose',
    top: 'On top of the amount',
    part: 'Part of the amount',
  },
  liability: {
    label: 'Import as what I owe',
    note: 'On, an amount above zero is money out, as a card’s statement writes it',
  },
  beside: {
    file: 'The file as it is',
    read: 'The file’s rows, read so far',
    more: (n: number) => `${n} more after these`,
    other: (currency: string) => `In ${currency}, which has no account picked yet`,
    moveNone: (currency: string) => `Moves to ${currency}, which has no account picked yet`,
    word: (word: string) =>
      word === '' ? 'No word for money out or in yet' : `“${word}” is neither money out nor in yet`,
  },
  preview: {
    label: 'The rows',
    out: 'Out',
    in: 'In',
    summary: (file: string, rows: number) =>
      `${file}: ${rows} ${rows === 1 ? 'row' : 'rows'}, nothing saved yet`,
    known: 'Imported before',
    paid: 'Paid',
    arrives: 'Arrives as',
    fee: 'Fee',
    someKnown: (file: string, rows: number, known: number) =>
      `${file}: ${rows} rows, ${known} imported before, nothing saved yet`,
    nothingNew: (file: string, known: number) =>
      `${file}: nothing new, ${known === 1 ? '1 row was' : `${known} rows were`} imported before`,
    other: (currency: string, held: string) =>
      `In ${currency}, and this account holds ${held}: the import waits for an account in ${currency}`,
    neither: (word: string) =>
      word === ''
        ? 'No word for money out or in: it won’t be written'
        : `“${word}” is neither money out nor in: it won’t be written`,
    notThrough: (word: string) =>
      word === ''
        ? 'No status: it won’t be written'
        : `“${word}” didn’t go through: it won’t be written`,
    moveNone: (currency: string) =>
      `Moves to ${currency}, and no account is picked for ${currency}: the import waits for one`,
    arrived: (currency: string) =>
      `Money in that arrived in ${currency}, not in what was sent: it stops the import`,
    zero: 'A move of no money: it won’t be written',
    zeroFee: 'A move of no money with a fee: it stops the import',
    wordWaits: (word: string) =>
      word === ''
        ? 'No word for money out or in: the import waits until it is answered'
        : `“${word}” is neither money out nor in: the import waits until it is answered`,
    moveWithin: (currency: string) => `Moves to another account in ${currency}`,
    moveUnread: 'A move, and Target amount isn’t read, so I can’t tell where it went',
    feeOther: (currency: string, held: string) =>
      `Its fee is in ${currency}, and this account holds ${held}: it stops the import`,
    withNeither: (summary: string, neither: number) =>
      `${summary}. ${neither === 1 ? '1 row left out for what it says' : `${neither} rows left out for what they say`}`,
    unread: (file: string) => `${file} has lines I can’t read, so nothing in it can be imported`,
  },
  mixed: {
    stop: (column: string, codes: readonly string[], held: string) =>
      `“${column}” holds ${joinNames(codes)}, and Currency is None, so every row would go in as ${held}`,
    feeIn: (column: string, codes: readonly string[]) =>
      `Fee in is “${column}”, which holds ${joinNames(codes)}, and Currency is None. Is that right?`,
    keep: 'Keep None',
  },
  lines: {
    date: (line: number, text: string) =>
      `Line ${line}: “${text}” isn’t a date I can read. Dates go year first, like 2026-07-14, or day, month and year, like 14 Jul 2026`,
    amount: (line: number, text: string) => `Line ${line}: “${text}” isn’t an amount I can read`,
    fits: (line: number, text: string, currency: string) =>
      `Line ${line}: ${currency} has no cents, and “${text}” has some`,
    currency: (line: number, text: string) =>
      `Line ${line}: “${text}” isn’t a currency code I know`,
    fee: (line: number, text: string) =>
      `Line ${line}: the fee “${text}” isn’t less than the amount it is part of`,
  },
  confirm: (account: string) => `Import into ${account}`,
  feeFor: (description: string) => `Fee for ${description}`,
  written: (
    file: string,
    account: string,
    counts: Pick<ImportWritten, 'written' | 'skipped' | 'other' | 'fees' | 'moves'> & {
      neither?: number
      joined?: number
    },
  ): string => {
    const { written, skipped, other, neither, fees, moves, joined } = counts
    const rows = (n: number) => (n === 1 ? '1 row' : `${n} rows`)
    const moveWords = (n: number) => (n === 1 ? '1 move' : `${n} moves`)
    const feeWords = (n: number) => (n === 1 ? '1 fee' : `${n} fees`)
    const moveCount = moves ?? 0
    const feeCount = fees ?? 0
    const joinedCount = joined ?? 0
    const was = (n: number) => (n === 1 ? 'was' : 'were')
    const writtenAs =
      written === 0 ? (feeCount > 0 ? feeWords(feeCount) : 'nothing new') : rows(written)
    const withParts = [
      ...(moveCount > 0 ? [moveWords(moveCount)] : []),
      ...(feeCount > 0 ? [feeWords(feeCount)] : []),
      ...(joinedCount > 0
        ? [joinedCount === 1 ? '1 joined to a transfer' : `${joinedCount} joined to transfers`]
        : []),
    ]
    const withClause = written > 0 && withParts.length > 0 ? ` with ${withParts.join(' and ')}` : ''
    const sortClause = written > 0 ? `, ${written - moveCount - joinedCount} left to sort` : ''
    const head = `${file}: ${writtenAs} written into ${account}${withClause}${sortClause}`
    const wasThere = skipped > 0 ? `. ${rows(skipped)} ${was(skipped)} there already` : ''
    const leftOut = other > 0 ? `. ${rows(other)} in another currency ${was(other)} left out` : ''
    const neitherLeft =
      neither !== undefined && neither > 0
        ? `. ${rows(neither)} ${was(neither)} left out for what ${neither === 1 ? 'it says' : 'they say'}`
        : ''
    return `${head}${wasThere}${leftOut}${neitherLeft}`
  },
  remove: {
    action: 'Remove import',
    ask: (file: string, n: number, accounts: readonly string[]) =>
      `${n === 1 ? '1 row' : `${n} rows`} you sorted or renamed will go with ${file}${accounts.length > 1 ? `, from ${joinNames(accounts)}` : ''}`,
    confirm: (n: number) => (n === 1 ? 'Remove it too' : 'Remove them too'),
    done: (file: string, n: number, accounts: readonly string[]) =>
      `Removed ${file}: ${n === 1 ? '1 row' : `${n} rows`} from ${joinNames(accounts)}`,
  },
}
