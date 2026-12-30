# Changelog

## [Unreleased]

### Added

- See where my ledger file is, and back up a copy of it where I choose.
- See what I spent in a month by category, against the month before, a month at a time.
- See a bank statement's rows before I import it.
- Import a bank statement's rows into an account, skipping any I already have.
- Say where money that came in is from.
- Import a card's statement as what I owe, and dates written like 28 Nov 2024.
- Check an account's balance against my statement, and see on the day's band whether my ledger agrees.
- See my imports, newest first, with how many rows each has left to sort.
- See a balance check on a day I spent nothing, in its place in the Ledger.
- Open an import and sort the rows it left, one at a time.
- Make an account's start meet a failing balance check, moved before its oldest row, and take it back with Ctrl+Z.
- Change or remove a balance check from its band, and take it back with Ctrl+Z.
- See which rows of a bank statement were imported before, and confirm only the new rows.
- Import a file that says in or out in a column of its own, leaving out rows that say neither.
- Be told when a file holds several currencies and Currency is None, before it is imported.
- Leave out payments a file's status column says never went through, sorting its words myself.
- Import a purchase paid in another currency as a spend in that currency, with what it cost.
- See each fee my bank charged as a spend of its own, beside what I bought.
- Import a move out of one of my accounts into another of mine in another currency, with its fee.
- Import one file into an account for each of its currencies, in one step I can undo.
- Import every move between my currencies in one file at once, into the accounts I pick.
- Remove an import I didn't mean, every account's part of its file at once; Ctrl+Z puts it back.
- Import a file again after removing its import, and get back every row I didn't delete myself.
- Set up an import in short steps, the four pickers a plain file needs first, see its rows beside each step, say there are no fees or other currencies and that every row counts, and an account for each currency only when my file has more than one.
- Import a file only once each of its currencies has an account, and see which still need one.
- Be asked before every row of a file is read as money in, or as money out, and before rows whose in or out word means nothing are left out.
- Set up an import on one screen, then check its rows on another that shows only the rows, any question about them, and Import.
- Have a bank's next file set up as I imported its last one, its accounts included.
- Have each currency's account suggested from the account I import into.
- Say which of my accounts a move in the same currency went to, when I import it.
- Be asked before a card's file goes in when most of its rows would read as money in.
- Keep a file's setup, until it is imported, for the next file I drop with the same columns.
- Be asked, when I import a bank's file, whether a row is a transfer I already have from another account of mine, so it counts once.
- Be asked the same of a move to another account of mine, once I say where it went.
- Be told, as I import a bank's file, of a transfer I already have that the file holds no row of.
- Be asked, when I sort a bank row onto another account of mine, whether that account's file already holds the same money, so it counts once.

### Changed

- A row a bank's file brought in stays on that file's account: moving it elsewhere says why, and saves nothing.
- Stop an import at a row whose fee or money in is in a currency it can't write, and leave out a move of no money.
- Refuse a statement with anything but spaces after a closing quote, naming the line where the quote opened.

## [2.0.0] - 2026-12-22

### Added

- Open a ledger in one file on my computer, with a backup before it upgrades.
- Write down a spend with its date, description, amount, account and category.
- Write down income and move money between accounts.
- Add accounts with a starting balance, and see each account's balance.
- Record spends in other currencies, convert them at a rate, and keep what foreign money cost.
- Write down a card spend before the bank says what it cost, and fill in the charge later.
- Change a spend's date, description, amount, accounts or category, or remove it and take it back.
- Undo a change with Ctrl+Z and redo it with Ctrl+Shift+Z.
- Enter spends in a batch, one line after another.
- See what I spent this week by category, against last week.
- See the amounts in Reports as paid or in my home currency, and which rates a figure used.
- See and fix missing currency rates, type one, use the nearest day's, or fetch the published ones online.
- See the currencies I hold, what each cost, and the day rates for a pair.
- Switch between light and dark themes and choose the ledger's density.
- Do anything from a command palette, with keys shown for the actions.
