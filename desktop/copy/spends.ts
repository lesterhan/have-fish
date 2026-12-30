// The words on the spends screen: the form, the list and the pane.

/** A line with one part set in the code face: where an import's file name goes. */
export type OriginPart = { text: string; code?: boolean }

export const spends = {
  /** The line that writes a spend, in the ledger: its parts, examples and refusals. */
  composer: {
    new: '+ New',
    /** The line's own pill, which isn't the header's button. */
    pill: 'New',
    done: 'Done',
    esc: 'Esc',
    tab: 'Tab',
    /** The parts, in the order they read, until each is filled. */
    parts: {
      from: 'from',
      date: 'date',
      amount: 'amount',
      charged: 'awaiting statement',
      description: 'description',
      to: 'to',
      arrived: 'arrived',
    },
    /** The first time, with no accounts yet: examples in the format to type. */
    examples: {
      from: 'assets:wallet',
      date: 'today',
      amount: '4.50',
      charged: '36.20',
      description: 'coffee',
      to: 'expenses:food:coffee',
      arrived: '80.00',
    },
    /** The charged part, read out: what the account paying was charged, in the one it holds. */
    chargedLabel: (code: string) => `charged, in ${code}`,
    /** The arrived part, read out: in the code To is kept to, or typed with its own. */
    arrivedLabel: (code: string | null) =>
      code === null ? 'arrived, with its code' : `arrived, in ${code}`,
    /** What the date list is called, read out. */
    dateList: 'Days it can read',
    /** Why a part was refused, two words where they say it; underlined red beside the input. */
    refused: {
      amount: 'not an amount',
      positive: 'not positive',
      date: 'not a day',
      from: 'not an income',
      to: 'not a category',
      account: 'not an account',
      same: 'same account',
      locked: 'currency locked',
      precise: 'too precise',
      currency: 'not a currency',
      /** No code, neither account kept to one, and no home: the words say where to choose one. */
      code: 'Need a currency code (eg. CAD), or choose home currency in Settings',
      form: 'not saved',
    },
  },
  /** The batch under the line: the lines this opening of the line has written. */
  batch: {
    /** What the batch is called, read out. */
    label: 'Just written',
    /** The mark on each line of it, at the end of its description. */
    tick: '✓',
    saved: 'Saved',
  },
  write: {
    /** The line's label, read out. */
    label: 'Write down a spend',
    /** What the To part offers, read out. */
    toList: 'Your categories and accounts',
    /** In a spend with no category: where it went. */
    unsorted: 'unsorted',
    /** The last option, for a name I haven't used: made when the spend is saved. */
    newCategory: (name: string) => `Create ${name}`,
    badCategory: "That isn't a name a category can have.",
    /** What the From part offers, read out: my accounts, then where money comes in from. */
    fromList: 'Your accounts and income',
    /** What a source's picker offers, read out. */
    sourceList: 'Your income',
    /** In an income row with no source: where it came from. */
    source: 'income source',
    /** From's last option, for a name none of mine has: money coming in from it, made on save. */
    newIncome: (name: string) => `Create income:${name}`,
    badIncome: "That isn't a name an income source can have.",
  },
  list: {
    label: 'Ledger',
    /** The headings over the ledger's columns. */
    columns: { from: 'From', amount: 'Amount', to: 'To', description: 'Description' },
    /** On the selected row's keycap, and beside it: Enter shows its details, R refiles it. */
    enter: 'Enter',
    details: 'details',
    refile: 'refile',
  },
  /** In a path picker: how long ago a path was used, and the key that opens a part of it. */
  picker: {
    used: {
      today: 'used today',
      yesterday: 'used yesterday',
      days: (days: number) => `used ${days} days ago`,
      now: 'now',
    },
    open: (name: string) => `Open ${name}`,
  },
  /** In place of a spend's description when it has none. */
  noDescription: '—',
  /** A date field holding something that isn't a day, typed long or the short way. */
  dateUnread: "That isn't a day it can read. Try y, -3, mon or 10-31.",
  /** A spend's details, open under its row, as a sentence of chips. */
  card: {
    label: 'The spend',
    /** The plain words between the chips. */
    sentence: {
      paid: 'Paid',
      at: 'at',
      from: 'from',
      on: 'on',
      into: 'into',
      with: 'with',
      and: 'and',
      convertedAt: 'converted at',
    },
    /** What each chip is called, read out. */
    chip: {
      amount: 'Amount',
      description: 'What for',
      from: 'From',
      date: 'Date',
      to: 'To',
      charged: 'Charged',
      rate: 'Rate',
    },
    close: 'Close',
    /** Close's keycap. */
    esc: 'Esc',
    remove: 'Remove',
    notSimple: "This one moves more than one amount, so it can't be changed here yet.",
    /** The charged chip's words while the bank hasn't said what it cost. */
    awaiting: 'awaiting statement',
    /** Where it came from, when, and on which computer. */
    origin: {
      manual: (when: string, place: string): OriginPart[] => [
        { text: `Written by hand · ${when} · ${place}` },
      ],
      system: (when: string, place: string): OriginPart[] => [
        { text: `Made by have-fish · ${when} · ${place}` },
      ],
      imported: (file: string, line: number, when: string, place: string): OriginPart[] => [
        { text: 'Imported from ' },
        { text: file, code: true },
        { text: `, line ${line} · ${when} · ${place}` },
      ],
      here: 'this computer',
      elsewhere: 'another computer',
    },
    /** The postings block's name. */
    postings: 'Postings',
    copy: 'Copy',
    /** Copy's word just after it is pressed. */
    copied: 'Copied',
    /** Said for each currency that balances, and each that doesn't. */
    balanced: (currency: string) => `${currency} balances`,
    unbalanced: (currency: string) => `${currency} doesn't balance`,
    /** What a posting calls an account that isn't in this ledger yet. */
    missingAccount: 'an account not here yet',
  },
  /** Both banks' files hold a transfer: where it arrived, what removing it took, what came back. */
  joined: {
    arrived: (name: string, day: string) =>
      `Both banks' files have it. It arrived in ${name} on ${day}.`,
    left: (name: string, day: string) => `Both banks' files have it. It left ${name} on ${day}.`,
    removed: (amount: string, from: string, to: string) =>
      `Removed ${amount} from both ${from} and ${to}. Undo puts it back.`,
    back: (name: string, amount: string, day: string) =>
      `${name}'s ${amount} from ${day} is back as a row of its own, to sort.`,
  },
  /** A sort onto another account asks first whether that account's file already holds it. */
  same: {
    title: (account: string) => `Is it already in ${account}’s file?`,
    lead: (account: string, amount: string, rows: number) =>
      rows === 1
        ? `${account}’s file has a row of ${amount} arriving that could be this transfer.`
        : `${account}’s file has ${rows} rows of ${amount} arriving that could be this transfer.`,
    leadPaid: (account: string, amount: string, rows: number) =>
      rows === 1
        ? `${account}’s file has a payment of ${amount} that could be this transfer.`
        : `${account}’s file has ${rows} payments of ${amount} that could be this transfer.`,
    yes: (day: string, words: string, inside: string | null) =>
      inside === null ? `Yes, ${day}: ${words}` : `Yes, ${day}: ${words}, in ${inside}`,
    no: 'No, keep both',
    twiceIn: (account: string, amount: string) => `Then ${account} holds ${amount} twice.`,
    twicePaid: (account: string, amount: string) => `Then ${account} is paid ${amount} twice.`,
    cancel: 'Cancel',
  },
  /** A transaction shown where I am, from a row that stands for it. */
  peek: { label: 'The transaction', ledger: 'Show in the Ledger' },
  /** A balance check against a statement: its form, and what a band says of one. */
  check: {
    /** The form's label, read out. */
    label: 'Check a balance against a statement',
    account: 'Account',
    day: 'At the end of',
    today: 'today',
    amount: 'It held',
    owes: 'What I owe is below zero: a card owing 30.00 is -30.00.',
    save: 'Check',
    /** Between Check and Cancel on a check: takes it off its day. */
    remove: 'Remove',
    /** On a failing check: makes the account's start meet it. */
    meet: 'Make the start meet this check',
    cancel: 'Cancel',
    noAccounts: 'Add an account to check first.',
    /** Said when Ctrl+B finds no check on the selected row's days. */
    none: 'No balance check on this day.',
    /** Refused in change mode: a check keeps its currency. */
    otherCurrency: (currency: string) =>
      `This check is in ${currency}. Check another currency as a new check.`,
    matches: 'matches',
    ledger: 'ledger says',
    off: 'off',
    toastMatches: (name: string, day: string) =>
      `${name} matches your statement at the end of ${day}.`,
    toastOff: (name: string, off: string, day: string) =>
      `${name} is ${off} off your statement at the end of ${day}.`,
    toastMet: (name: string, after: string, afterDay: string, before: string, beforeDay: string) =>
      `${name}'s start is now ${after} on ${afterDay}, was ${before} on ${beforeDay}.`,
    toastStartRemoved: (name: string, before: string, beforeDay: string) =>
      `${name}'s start of ${before} on ${beforeDay} came to zero, so it is removed.`,
  },
}
