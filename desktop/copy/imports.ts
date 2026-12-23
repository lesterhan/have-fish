// The words on the Import place: a statement dropped, its columns mapped, its rows shown
// and written, and the imports listed.

import type { ImportWritten } from '../shared/commands'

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
    quote: (file: string, line: number) => `${file}: the quote opened on line ${line} never closes`,
    ragged: (file: string, line: number, cells: number, columns: number) =>
      `${file}: line ${line} has ${cells} cells, and its header ${columns}`,
  },
  account: {
    label: 'Into',
    choose: 'Choose an account',
    none: 'Add an account that holds one currency, in Accounts, to import into it',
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
    noDirection: 'None, each amount has its own sign',
  },
  direction: {
    out: 'Money out is',
    in: 'Money in is',
    choose: 'Choose a word',
    rest: (word: string) => `${word} is money in`,
  },
  liability: {
    label: 'Import as what I owe',
    note: 'On, an amount above zero is money out, as a card’s statement writes it',
  },
  preview: {
    label: 'The rows',
    out: 'Out',
    in: 'In',
    summary: (file: string, rows: number) =>
      `${file}: ${rows} ${rows === 1 ? 'row' : 'rows'}, nothing saved yet`,
    known: 'Imported before',
    someKnown: (file: string, rows: number, known: number) =>
      `${file}: ${rows} rows, ${known} imported before, nothing saved yet`,
    nothingNew: (file: string, known: number) =>
      `${file}: nothing new, ${known === 1 ? '1 row was' : `${known} rows were`} imported before`,
    other: (currency: string, held: string) =>
      `In ${currency}, and this account holds ${held}: it won’t be written`,
    neither: (word: string) =>
      word === ''
        ? 'No word for money out or in: it won’t be written'
        : `“${word}” is neither money out nor in: it won’t be written`,
    withNeither: (summary: string, neither: number) =>
      `${summary}. ${neither === 1 ? '1 row' : `${neither} rows`} neither money out nor in, left out`,
    unread: (file: string) => `${file} has lines I can’t read, so nothing in it can be imported`,
  },
  mixed: {
    stop: (column: string, codes: readonly string[], held: string) => {
      const list =
        codes.length <= 1
          ? codes.join('')
          : `${codes.slice(0, -1).join(', ')} and ${codes.at(-1) ?? ''}`
      return `“${column}” holds ${list}, and Currency is None, so every row would go in as ${held}`
    },
    keep: 'Keep None',
  },
  lines: {
    date: (line: number, text: string) =>
      `Line ${line}: “${text}” isn’t a date I can read. Dates go year first, like 2026-07-14, or day, month and year, like 14 Jul 2026`,
    amount: (line: number, text: string) => `Line ${line}: “${text}” isn’t an amount I can read`,
    fits: (line: number, text: string, currency: string) =>
      `Line ${line}: ${currency} has no cents, and “${text}” has some`,
  },
  confirm: (account: string) => `Import into ${account}`,
  written: (
    file: string,
    account: string,
    counts: Pick<ImportWritten, 'written' | 'skipped' | 'other'> & { neither?: number },
  ): string => {
    const { written, skipped, other, neither } = counts
    const rows = (n: number) => (n === 1 ? '1 row' : `${n} rows`)
    const was = (n: number) => (n === 1 ? 'was' : 'were')
    const head =
      written === 0
        ? `${file}: nothing new written into ${account}`
        : `${file}: ${rows(written)} written into ${account}, ${written} left to sort`
    const wasThere = skipped > 0 ? `. ${rows(skipped)} ${was(skipped)} there already` : ''
    const leftOut = other > 0 ? `. ${rows(other)} in another currency ${was(other)} left out` : ''
    const neitherLeft =
      neither !== undefined && neither > 0
        ? `. ${rows(neither)} neither money out nor in ${was(neither)} left out`
        : ''
    return `${head}${wasThere}${leftOut}${neitherLeft}`
  },
}
