// Settings' words: this computer's own, the ledger's home currency, and the version line.

export const settings = {
  title: 'Settings',
  line: 'The home currency is the ledger’s; the rest is this computer’s.',
  home: 'Home currency',
  homeNote: 'Reports total in it, on every computer with this ledger.',
  /** The first option of the home currency's list: no home, above the codes. */
  none: 'None',
  /** Under the list while none is chosen. */
  noneNote: 'With none, reports keep each currency apart, on every computer with this ledger.',
  rates: 'Look up rates online',
  updates: 'Check for updates',
  /** What an update check sends, and to whom. */
  updatesNote:
    'Ask GitHub, where have-fish is released, for a newer version at each launch. Data sent for each check: your IP address and a random id, made once on this computer.',
  /** The last line of Settings: which build this is, package.json's version. */
  version: (release: string) => `Version ${release}`,
}
