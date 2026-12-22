// The app's own name, the window's title and the page's, and its places down the left.

export const app = {
  name: 'have-fish',
  places: {
    label: 'Places',
    ledger: 'Ledger',
    accounts: 'Accounts',
    reports: 'Reports',
    import: 'Import',
    settings: 'Settings',
    collapse: 'Collapse the sidebar',
    expand: 'Expand the sidebar',
  },
  /** What stopped something, under a place's header or its tabs. */
  notice: { dismiss: 'Dismiss' },
  /** A message at the window's foot: shown from anywhere, gone after a while. */
  toast: {
    label: 'Messages',
    dismiss: 'Dismiss',
    nothingToFix: 'No guessed rates to fix here.',
  },
  /** Where something is still to come, said the same way everywhere. */
  underConstruction: 'Under construction 🚧',
  /** Before a day band's day, when it's one of these. */
  days: {
    today: 'Today',
    yesterday: 'Yesterday',
    /** A run of days, such as a report's week. */
    span: (start: string, end: string) => `${start} to ${end}`,
  },
}
