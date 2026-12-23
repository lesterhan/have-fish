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
    paid: 'Paid there',
    noPaid: 'None, every row paid in the account’s currency',
    paidIn: 'Paid there in',
    noPaidIn: 'None, so Paid there isn’t read',
    noDirection: 'None, each amount has its own sign',
    status: 'Status',
    noStatus: 'None, every row is read',
    fee: 'Fee',
    noFee: 'None, no fee is read',
    feeIn: 'Fee in',
    noFeeIn: 'None, every fee is in the account’s currency',
  },
  direction: {
    out: 'Money out is',
    in: 'Money in is',
    choose: 'Choose a word',
    rest: (word: string) => `${word} is money in`,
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
  preview: {
    label: 'The rows',
    out: 'Out',
    in: 'In',
    summary: (file: string, rows: number) =>
      `${file}: ${rows} ${rows === 1 ? 'row' : 'rows'}, nothing saved yet`,
    known: 'Imported before',
    paid: 'Paid',
    fee: 'Fee',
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
    notThrough: (word: string) =>
      word === ''
        ? 'No status: it won’t be written'
        : `“${word}” didn’t go through: it won’t be written`,
    feeOther: (currency: string, held: string) =>
      `Its fee is in ${currency}, and this account holds ${held}: it won’t be written`,
    withNeither: (summary: string, neither: number) =>
      `${summary}. ${neither === 1 ? '1 row left out for what it says' : `${neither} rows left out for what they say`}`,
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
    counts: Pick<ImportWritten, 'written' | 'skipped' | 'other' | 'fees'> & { neither?: number },
  ): string => {
    const { written, skipped, other, neither, fees } = counts
    const rows = (n: number) => (n === 1 ? '1 row' : `${n} rows`)
    const feeRows = (n: number) => (n === 1 ? '1 fee' : `${n} fees`)
    const was = (n: number) => (n === 1 ? 'was' : 'were')
    const hasFees = fees !== undefined && fees > 0
    const head =
      written === 0
        ? hasFees
          ? `${file}: ${feeRows(fees)} written into ${account}`
          : `${file}: nothing new written into ${account}`
        : hasFees
          ? `${file}: ${rows(written)} written into ${account} with ${feeRows(fees)}, ${written} left to sort`
          : `${file}: ${rows(written)} written into ${account}, ${written} left to sort`
    const wasThere = skipped > 0 ? `. ${rows(skipped)} ${was(skipped)} there already` : ''
    const leftOut = other > 0 ? `. ${rows(other)} in another currency ${was(other)} left out` : ''
    const neitherLeft =
      neither !== undefined && neither > 0
        ? `. ${rows(neither)} ${was(neither)} left out for what ${neither === 1 ? 'it says' : 'they say'}`
        : ''
    return `${head}${wasThere}${leftOut}${neitherLeft}`
  },
}
