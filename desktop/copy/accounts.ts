// The words on the accounts screen: the list, and the pane where an account is added.

import type { AddableKind } from '@have-fish/core/account-kind'

export const accounts = {
  add: 'Add account',
  /** The place's views, as tabs. */
  tabs: { accounts: 'Accounts', currencies: 'Currencies' },
  /** The Currencies tab: the home currency's line, and a line for each currency I hold. */
  currencies: {
    label: 'Currencies',
    home: (code: string) => `${code} is your home currency`,
    /** Under its head while the ledger has no home currency. */
    noHome: 'No home currency: choose one in Settings to see what each cost',
    held: (code: string, figure: string, count: number) =>
      `${code} · ${figure} across ${count} ${count === 1 ? 'account' : 'accounts'}`,
    owed: (code: string, figure: string, count: number) =>
      `${code} · ${figure} owed across ${count} ${count === 1 ? 'account' : 'accounts'}`,
    unknown: 'cost unknown',
    none: 'You hold no other currency.',
    /** A currency's pane: its rate as the title, and the rows its cost comes from. */
    pane: {
      label: 'The currency',
      back: 'Back to the currencies',
      rows: 'Where its cost comes from',
      start: 'Start',
      for: 'for',
      worth: 'worth',
      rateOf: 'rate of',
    },
    /** A currency's day rates, under its cost rows, and a field to change one. */
    rates: {
      label: 'Day rates',
      typed: 'typed',
      fetched: 'fetched',
      /** A day a rate was needed for and none was there, nor any day's to borrow. */
      missing: 'no rate',
      none: 'Rates you type or fetch in Reports show here.',
      field: 'Rate',
      /** Before the field: one of the home currency, as so much of the picked one. */
      one: (home: string) => `1 ${home} =`,
    },
  },
  list: {
    label: 'Accounts',
    /** The headings over the list's columns. */
    columns: { account: 'Account', kind: 'Kind', balance: 'Balance' },
  },
  /** In my words: never asset, liability or equity. */
  kinds: {
    cash: 'Cash',
    bank: 'Bank account',
    card: 'Card',
    loan: 'Loan',
  } satisfies Record<AddableKind, string>,
  /** A starting balance's description, in the ledger and its hledger export. */
  startDescription: 'Starting balance',
  /** A card's or a loan's balance, as what I owe on it; first, so the amounts line up. */
  /** Before what I owe on an account: shown above zero. */
  owed: 'owed',
  /** After what waits on an account for what the bank will charge it. */
  awaiting: 'awaiting statement',
  /** In place of a currency, for an account that can hold any. */
  anyCurrency: 'Any currency',
  /** With a first account held to a currency, on a ledger with no home: a toast that asks. */
  homeOffer: {
    ask: (code: string) => `Make ${code} your home currency?`,
    yes: 'Yes',
    no: 'Not now',
  },
  pane: {
    label: 'The account',
    adding: 'Add an account',
    name: 'Name',
    kind: 'Kind',
    currency: 'Currency',
    /** The currency list's first choice while there is no home currency: not one it can hold. */
    firstChoice: 'Choose a currency',
    /** Under the currency list, saved on that first choice. */
    notChosen: 'Choose its currency',
    /** Under Kind, saying what the kind means for my money. */
    hints: {
      cash: 'Notes and coins: money you have.',
      bank: 'Chequing or savings: money you have.',
      card: 'A credit card. Spending on it adds to what you owe.',
      loan: 'Money you owe, like a car loan.',
    } satisfies Record<AddableKind, string>,
    holdsOnly: (currency: string) => `It holds only ${currency}.`,
    holdsAny: 'It can hold any currency.',
    /** Folded away until opened: what I have in it, or owe on a card or a loan. */
    start: {
      have: 'How much is in it today?',
      owe: 'How much do you owe on it today?',
    },
    started: { have: 'Started with', owe: 'Owed at the start' },
    /** The field the folded question opens: how much. */
    amount: 'Amount',
    /** What the start cost, in the home currency. */
    cost: 'Cost',
    costAt: (rate: string) => `at ${rate}`,
    /** The form that says what a start already made cost. */
    costForm: 'What it cost',
    saveCost: 'Save',
    saveStart: 'Save',
    save: 'Add account',
    cancel: 'Cancel',
    back: 'Back to the list',
    nothing: 'Accounts you add show up here.',
  },
}
