// The words on the Reports place: spending as a tree, over a week or a month beside the one before.

const weekWords = {
  label: 'The week shown',
  before: 'The week before',
  after: 'The week after',
  earlier: '◀',
  later: '▶',
  thisOne: 'This week',
  button: 'Week',
  sum: {
    thisOne: (spent: string, before: string) => `Spent ${spent}, against ${before} last week`,
    another: (spent: string, before: string) => `Spent ${spent}, against ${before} the week before`,
  },
  headings: {
    thisOne: { shown: 'This week', before: 'Last week' },
    another: { shown: 'That week', before: 'Week before' },
  },
  empty: 'No spending in this week or the week before.',
  nothing: 'Nothing in the week shown.',
}

const monthWords = {
  label: 'The month shown',
  before: 'The month before',
  after: 'The month after',
  earlier: '◀',
  later: '▶',
  thisOne: 'This month',
  button: 'Month',
  sum: {
    thisOne: (spent: string, before: string) => `Spent ${spent}, against ${before} last month`,
    another: (spent: string, before: string) =>
      `Spent ${spent}, against ${before} the month before`,
  },
  headings: {
    thisOne: { shown: 'This month', before: 'Last month' },
    another: { shown: 'That month', before: 'Month before' },
  },
  empty: 'No spending in this month or the month before.',
  nothing: 'Nothing in the month shown.',
}

export const reports = {
  title: 'Spending',
  /** The popover of a guessed figure's lines. */
  guesses: {
    label: 'The rates this amount guessed',
    /** A line's label: what its field takes. A missing currency's line names no day. */
    rate: (currency: string, home: string, day: string | null) =>
      day === null
        ? `Rate of 1 ${currency} in ${home}:`
        : `Rate of 1 ${currency} in ${home}, on ${day}:`,
    /** A line for money I didn't buy: its day is the day the money came. */
    came: (currency: string, home: string, day: string) =>
      `Rate of 1 ${currency} in ${home}, on ${day}, the day this ${currency} came:`,
    /** A missing card's page, under its title: that there is no rate at all. */
    missing: (currency: string, home: string) => `Ledger has no rates for ${currency} → ${home}.`,
    nearest: 'Use nearest rates',
    /** The same, on a card's page: the borrowed rate it uses, saved as its day's own. */
    keep: 'Keep this rate',
    /** A card's page: its title by its mark, why a borrowed one borrows, and from when. */
    page: {
      title: {
        missing: 'Missing rate',
        borrowed: 'Borrowed rate',
        mine: 'Your own rate',
        estimate: 'Fetched rate',
        cost: 'Average rate',
      },
      noRate: (currency: string, home: string, day: string) =>
        `Ledger has no ${currency} → ${home} rate for ${day}.`,
      /** A missing card's page: what to do, around its caution chip, `?`, which asks for the
          rate in its place, and the chip's name. */
      enter: { before: 'Enter a rate', after: ', or fetch one.', chip: '?', name: 'Enter a rate' },
      /** Once its line is fixed: what the day lacked, and the rate's lead, now its own. */
      had: (currency: string, home: string, day: string) =>
        `Ledger had no ${currency} → ${home} rate for ${day}.`,
      yours: (day: string) => `Your rate for ${day}:`,
      rateFor: (day: string) => `Rate for ${day}:`,
      /** Before the caution chip: whose rate the figure uses now. */
      using: (from: string) => `Using ${from}'s rate:`,
      /** The caution chip's name: the borrowed rate, which opens the field to type one. */
      fix: (rate: string) => `${rate}, enter your own rate`,
      /** Beside a line's open field, while it has the cursor: the key that saves it. */
      save: { key: 'Enter', word: 'Save' },
    },
    /** Under a line's field once its rate is saved, in place of what was typed means. */
    saved: 'Saved ✓',
    /** Under a line's field once a fetch filled it with its own day's rate. */
    fetched: 'Fetched ✓',
    /** The same, for a rate published on another day: a weekend's, from the Friday before. */
    fetchedOf: (day: string) => `Fetched rate of ${day} ✓`,
    /** Under a line's field once Use nearest rates or Use it filled it: the day the rate is of. */
    savedFrom: (day: string) => `Saved rate from ${day} ✓`,
  },
  /** A sure rate's words: the popover's label, and where each came from. */
  used: {
    label: 'The rates this amount used',
    mine: 'You typed it',
    estimate: 'Fetched',
    /** The words for a rate from the pool: an average of what it cost and what money I didn't
        buy was worth. */
    cost: (currency: string) => `Your ${currency}'s average rate`,
    /** On a cost card's page: what the average blends, and where its rows are listed. */
    blend: (currency: string) =>
      `Blends what your ${currency} cost with their rate on arrival. Details in Accounts → Currencies.`,
  },
  /** The cards of a figure's rates popover: its title, and how each card's rate stands. */
  cards: {
    title: (home: string) => `Currency rates vs. ${home}`,
    /** The cards' two sections: the rates still to fix, then the sure ones. */
    uncertain: 'Uncertain rates',
    /** The first section's heading once every rate in it has been fixed here. */
    allFixed: 'All fixed up.',
    certain: 'Certain rates',
    /** What a missing or a borrowed card's icon says; a sure one's says `used`'s words. */
    missing: 'No rate',
    borrowed: 'Borrowed',
    /** A card's page: back to every card. */
    back: '← All rates',
    /** A card's page: the next card that still needs work. */
    next: 'Next →',
    /** Escape's hints: back, beside ← All rates on a page; close, at the cards' top right. */
    esc: { key: 'Esc', back: 'Back', close: 'Close' },
  },
  /** Fetching the published rates, in the guessed figure's popover. */
  fetch: {
    open: 'Fetch rates',
    /** Beside Fetch rates: where the rates come from. */
    globe: '🌍',
    /** Fetch rates while its fetch waits. */
    fetching: 'Fetching…',
    /** A Fetch that asks before it fetches: the words it shows, and the ask's own name. */
    question: 'Fetch rates?',
    /** Asked before a fetch: where the rates come from, then what a fetch sends, as a list. */
    from: 'Use exchange rates from the European Central Bank, served by frankfurter.dev.',
    sent: 'Data sent for each fetch:',
    data: ['Your IP address', 'Dates you need the rates for', 'Currencies you need the rates for'],
    /** The same, as one line: the note under Settings' switch. */
    sends:
      'Use exchange rates from the European Central Bank, served by frankfurter.dev. Data sent for each fetch: your IP address, dates and currencies you need rates for.',
    once: 'Allow this once',
    always: 'Always allow',
    /** Always allow's message at the window's foot: lookup is on, and where to change it. */
    allowed: 'Fetch rates from the web: always allowed. Change it in Settings.',
    /** The ask's way back: the popover as it was, and nothing fetched. */
    nevermind: 'Nevermind',
    /** A day the ECB published nothing for, or several. */
    none: (currency: string, days: string[]) =>
      days.length === 1
        ? `The ECB has no ${currency} rate for this day. Enter a rate.`
        : `The ECB has no ${currency} rates for these dates. Enter a rate.`,
    /** Its last rate before the missed days, which Use it fetches instead. */
    older: (currency: string, from: string, rate: string) =>
      `The closest ${currency} rate is ${rate}, from ${from}.`,
    use: 'Use it',
  },
  week: { ...weekWords, thisWeek: weekWords.thisOne },
  month: { ...monthWords, thisMonth: monthWords.thisOne },
  /** The switch between a week and a month. */
  by: {
    label: 'Show by',
    week: weekWords.button,
    month: monthWords.button,
  },
  /** The header's quiet line: what went out, against the period before. */
  sum: {
    thisWeek: weekWords.sum.thisOne,
    another: weekWords.sum.another,
    thisMonth: monthWords.sum.thisOne,
    anotherMonth: monthWords.sum.another,
  },
  tree: {
    label: 'Spending by category',
    headings: {
      name: 'Where it went',
      thisWeek: weekWords.headings.thisOne,
      another: weekWords.headings.another,
      thisMonth: monthWords.headings.thisOne,
      anotherMonth: monthWords.headings.another,
      change: 'Change',
    },
    /** A category with categories under it: closed, then open. */
    closed: '▶',
    open: '▼',
    /** A period with nothing spent on it. */
    dash: '–',
    /** `+`, before each uncounted amount above zero; in a period's figure, not the first alone. */
    plus: '+',
    /** `−`, the same place, below zero: a refund, or in the change, one last period had more. */
    minus: '−',
    change: { more: 'more', less: 'less', same: 'same' },
    total: 'All spending',
    empty: weekWords.empty,
    emptyMonth: monthWords.empty,
    unsorted: 'Unsorted',
    /** What went to a category itself, beside the ones under it. */
    own: (name: string) => `Just ${name}`,
    /** What a figure's tooltip says: a guess's rates are missing, a sure one's are there. */
    look: {
      guessed: 'Currency rates missing',
      converted: 'See currency rates',
    },
  },
  spends: {
    label: 'Its spends',
    /** A row with nothing spent on it this period, so its spends list has nothing. */
    nothing: weekWords.nothing,
    nothingMonth: monthWords.nothing,
    asPaid: 'As paid',
    inHome: (code: string) => `In ${code}`,
  },
  card: { label: 'The spend picked' },
}
