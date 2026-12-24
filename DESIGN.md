# DESIGN.md

The design of the rewrite: the desktop app in `core/` and `desktop/`. `AGENTS.md` says how to
build; this says what to build and what it should feel like. It is being worked out, and it
grows only when something is built on it.

The current app's design is `frontend/DESIGN.md`. It is in maintenance and retires with that
app.

---

## Three priorities

High-level on purpose, and refined as the rewrite progresses. The system below serves them.

### Speed and reliability

Complex workflows are quick, easy and dependable. The yardstick is importing a large monthly
statement: it should feel short, and nothing in it should make you wonder whether it worked.

### Clarity

Financial screens are crowded with numbers and accounts. Whoever is looking finds the number
that matters to them quickly, and everything else steps back.

### Delight

have-fish has personality: the spirit of the weird JavaScript websites and small video games
its owner grew up making. It is not a bank app's careful neutrality.

## Show, don't tell

The app shows how it works through what is on the screen rather than sentences about it: a
keycap beside the action it starts, a part that shows the word it wants, an example in the format
to type, the options you can pick, state you can see. On a screen full of numbers every word is a
cost. Every screen is reviewed with one question: what here is a sentence explaining something the
screen could show?

## The system

What the screens are built from. They move onto it one at a time; a screen that hasn't yet stays
plain, with every visual value from `tokens.css`. Nothing is ported from the current app's look.

### Type

Four faces, each by its job: the sans for the interface, the serif for titles, the figures mono
for amounts and dates, the code mono for account paths and a bank's own text.

| Step | Regular | For |
|---|---|---|
| `--text-cap` | 9px | A keycap's word, as Ctrl or Enter |
| `--text-key` | 11px | Keycaps, tags, pills |
| `--text-small` | 12px | Day bands, where a transaction came from, a refusal's reason |
| `--text-quiet` | 13px | The From column, options in a picker, the sidebar |
| `--text-base` | 14px | Rows, fields, buttons |
| `--text-sentence` | 15px | The details card's sentence, the palette's input |
| `--text-title` | 20px | A place's title |

- Weights are 400, 500 for labels and a path's last part, 600 for titles and totals.
- Every amount, date, count and total is in the figures mono with `tabular-nums`, right-aligned in
  its column, so a column of amounts lines up on the decimal point. In a column, every amount keeps
  a slot for its code, empty where it goes unsaid, and a whole currency keeps its cents' width
  blank (`1,500    JPY`), so points and units line up. `desktop/e2e/currency.e2e.ts` holds it.
- A size in a component is a type token, never a number.

### Money and days

- **An amount** is grouped by thousands with a comma, with as many decimals as its currency has
  (`1,234.50`, `¥1,500` as `1,500`), and a true minus (−).
- **The home currency goes unsaid where it repeats down a list** (the Ledger, a report): any other
  says its code after the amount, small and quiet (`35.00 EUR`). The home currency is the one the
  ledger chose in Settings, none until it chooses one. With None chosen there is no home: every
  amount says its code, Reports count nothing and say each currency apart, and Currencies says
  what I hold with no cost. **A balance says its code, home included** (`1,250.00 CAD`), on
  Accounts' rows and their totals. A transaction's details always say the code.
- **A row's sign reads without colour**: a spend has none, money in has `+` and the money-in
  colour, a transfer has ⇄ before it.
- **A converted figure says how sure it is.** A guess, from a rate borrowed from another day or none
  at all, has a wavy line in the error's colour, and opens a card for each day and currency behind
  it, on a click or, for a selected row's change, with G. Resting on a figure that opens says so:
  `Currency rates missing` on a guess, `See currency rates` on a sure one. One from a sure rate,
  fetched, typed or the currency's average, has a dotted line, muted, and opens cards like a
  guess's, each card's page saying where its rate came from. One in the home currency, or at the
  card's own charge, has none. A row or total takes the least sure of its spends, and a change the
  less sure of its two weeks. A spend's line in Reports' list, read in the home currency, is marked
  the same way, and is never a button: the cards open from the tree. Money of unknown cost in a
  currency's pane on the Currencies tab takes the same wavy line, its words `cost unknown`: it is
  the money a rate can't yet speak for. Money I didn't buy, worth another day's rate there, takes it
  on `rate of` and that day, and the currency's rate in its line and its pane's title takes it while
  the average holds such money. A day rate's row for a day that had none takes it on `no rate`, or
  on `rate of` and the day it borrowed; `Guessed` draws each.
- **A figure's rates are tiles**, one size, in a glass popover: a disc ringed in its state's ink
  holding the mark's icon (a question mark missing, two arrows borrowed, a pencil typed, a globe
  fetched, a receipt the currency's average), then the currency and its symbol, the month and day as
  words (`Oct · 23`, never a lone number, which reads as maths), and the rate when there is one. A
  day of another year wears its year in a pill on the disc's foot, as a skill wears its level. A
  tile is lit from above and bevelled, with no shadow, its radius twice a card's so it is as round
  as its disc. Missing and borrowed come first, under Uncertain rates, the tile warmed by the
  caution's orange and edged in it; one fixed while the popover is open keeps its place there, its
  look changed, so nothing moves under the cursor. Its heading counts what is still to fix, and says
  `All fixed up.` once none are. The certain ones fold away under their heading, with their count,
  while any are uncertain. Its title carries Escape's hint at its right, `Esc ✕`. A popover with
  nothing left to act on has no foot, no Done or Close: Escape or a click away shuts it. A long
  popover scrolls with a thin bar, its last line fading while more is under it.
- **A card's page says it in words, with no tile.** Under a quiet `← All rates`, its `Esc` beside it
  with no icon (the arrow says back), it opens with one faint box with the tile's raised look: the
  card's icon and its kind (`Borrowed rate`, `Missing rate`, `Your own rate`, `Fetched rate`,
  `Average rate`) over what that means (`Ledger has no EUR → CAD rate for Fri 23 Oct.`), warmed by
  the caution while the rate is still to fix and neutral once it is sure. A line still to fix is
  then one sentence ending in an orange chip, and an orange chip is mine to fix: `Using Thu 22 Oct's
  rate: 1.5012`, or `Enter a rate ?, or fetch one.` Pressed, the chip becomes the input in place, as
  a sentence's chip does, and stays while the cursor is in it, `Enter ✓` after it while it has the
  cursor: it saves on Enter or on leaving, with no button to say so. Why a rate was refused takes a
  line of its own under the sentence, never beside the chip; an older rate a fetch found is said at
  the sentence's size, and its `Use it` is the page's one primary button. Saved, the page takes its
  new kind at once (`Your rate for Fri 23 Oct: 1.5`, `Saved ✓`). The page's foot says `Keep this
  rate`, which saves the borrowed rate as the day's own. Its words say you, never I or my.
- **What a figure couldn't count goes under it**, a line per currency by code, small and
  quiet: `36.20`, then `+ 1,500 JPY`. A figure with nothing counted reads that alone, never
  `0.00`. With no home, one with nothing in any currency reads `–`. The change nets each currency
  between the weeks and signs it: `13.65 more`, then `− 1,500 JPY` for yen only last week; with
  nothing counted moved, the signed line alone.
- **A day** reads `Thu 5 Nov`, with the year when it isn't this one (`Thu 5 Nov 2025`). A day band
  puts `Today ·` or `Yesterday ·` before it. A moment reads `Thu 5 Nov 2026, 12:40`.

### Space and density

- Space steps by 4px: `--space-1` 4px to `--space-8` 32px. A place's content sits 16px in, 12px
  below the narrow width.
- **Density is a setting**, in the View menu and the palette beside zoom. It sets the row height,
  the day's band and the base type size, and the other type steps move with the base; the layout
  keeps its shape. Zoom scales everything.

| Density | Row | Band | Base type |
|---|---|---|---|
| Compact | 30px | 26px | 13px |
| Regular (default) | 33px | 26px | 14px |
| Comfortable | 40px | 26px | 14px |
| Large | 46px | 32px | 16px |

The band is the day's, over its first row: shorter than a row in the three tighter steps, and
taller than Compact's rows in Large.

### Layout

- **The sidebar** is 176px on the deepest rung and holds places only, each an icon, its word and
  its keycap. The button at its top left collapses it to the icons alone, 48px wide; it opens
  expanded each time. Collapsed, each icon's `Tooltip` says its place and its keys; the button,
  with no words either way, always has one. Every row is 32px tall with the icon 8px in, collapsed or not, so folding
  moves nothing but the width. Below the narrow width the places go across the top as words.
- **A place** is a header (its title, one quiet line, at most one primary button), or, where it
  has more than one view, its tabs: the tab says where you are, the title is heard and not shown,
  and each tab's action sits quietly at the head of its list (Accounts). Then a notice when
  something was refused, and its list at full width. Nothing persistent sits beside the list.
  Reports is the one place with two lists side by side: the tree, and the spends
  of what's selected in it.
- **Details open in place**, under their row: a click selects a row, and a second click or Enter
  opens it. Esc puts back what was typed and closes them; reaching for another row closes them
  and keeps what was typed. They stay open however far the list scrolls, and taller than the
  list, their row stays in view and they run on below it. A row that stands for a transaction the
  Ledger lists, as a cost's on the Currencies tab, opens no details: a click or Enter shows the
  transaction on glass under the row, its sentence read only, with Show in the Ledger, which
  shows it there, selected as after an undo, with the cursor there. Pickers open under their
  field, and the palette opens near the top of the window, as glass over a window left as it is.
- **The ledger's columns** read left to right as what happened: From (a fifth of the list,
  120px to 240px, since an account's name is short), Amount (134px), To, then Description, To
  given a little more than Description. The list runs to the window's edges; only the header
  keeps a margin. Day bands carry their date and the day's net. A list narrower than 520px drops
  From (the details still show it): it's the list that runs out, not the window, so this holds
  beside the pane at the size the window opens and in Reports' half too.
- **One narrow width, 44rem.** Below it the places go across the top as a strip, and content sits
  12px in. A half-screen window at 200% lands here, and the 360px minimum is a layout, not a
  clipping.

### Surfaces

A surface sits on the same rung of the lightness ladder in every theme (Themes, below). OKLCH
lightness, light / dark:

| Rung | Light | Dark | What sits on it |
|---|---|---|---|
| Sidebar | 0.90 | 0.15 | The places |
| Background | 0.99 | 0.215 | The work: rows, the card, the composer, pickers, the palette |
| Band | 0.948 | 0.262 | Day bands, the card's foot, chips, a text field's ground, the composer's part being typed in |
| Selected | 0.918 | 0.30 | The selected row, the active option |
| Rule | 0.895 | 0.312 | The line under each row |

- **Floating layers are opaque where you read from them** (the card, pickers, the date list,
  tooltips), and the palette, a figure's rates popovers, a transaction shown from its row and the
  toast are glass. Pickers, tooltips and the palette lift with a shadow from `tokens.css`; the
  card and the composer sit in the list and lift with an accent ring drawn inside their edge, so
  it never paints over a neighbour.
- **Glass is a layer the window shows through**, blurred: the palette, a `Popover` given
  `glass` (a figure's rates, a transaction shown from its row, the toast), and any floating layer
  that marks itself `data-glass`. It wears `--color-glass` (the background at 35%) under
  `--glass-filter` (a 12px blur, saturated), and the window behind it is left as it is, with no
  scrim. In light it is the band's grey rather than the background's white, so it shows over a white
  window. Its edge is never the accent: a hairline of `--color-glass-edge` (the border at 40% in
  light, white at 14% in dark), and light glinting off its top, a line of `--color-glass-shine`
  brightest at the middle and gone by the corners. Under reduced transparency the edge is the
  border and there is no glint. On glass, rows draw no rule (the window's own show through), a band's head is tinted
  darker (`--color-glass-band`, the sidebar at half) and blurs what scrolls under it, and a
  group's first row fills only under its head. The contract checks ink on glass laid over every
  surface it can float above. `prefers-reduced-transparency` makes it the solid background and
  band, with no blur.
- **Stepping back:** while the composer is open the list, its bands and its headings step back,
  and while a card is open the rest of the list does: grey and at half strength (`--step-back`),
  still sharp. Only the list steps back, not the window, so the title and the sidebar stay as
  they are. What steps back isn't for reading; reaching for it closes what's open.

### Parts

Every screen is built from parts, and each part is built once. The design is known before the
screens are rebuilt, so a part that several screens will use is built as a part by the first
screen that needs it, not copied until a third copy forces it out.

1. **A part lives in `desktop/renderer/parts/`**, one per file. Its rules are in a `.ts` module
   beside it, tested without a DOM, as `listbox.ts` and `path.ts` already are. The ledger's
   components, `Postings` and `PathPicker` among them, live in `ledger/`, with their rules
   (`picker.ts`, `selection.ts`) beside them there.
2. **A place's style is layout only**: grid, widths, gaps, order. Colour, type, borders, radius,
   shadow and motion belong to parts and to `tokens.css`.
3. **Use, extend, or replace.** Use a part that does the job. Extend it with a prop only when the
   prop names a variant of the same thing; a boolean that changes what it is makes a second part.
   A component past 150 script lines, 10 props or 5 `$state`s, or growing a third mode, is asking
   to be two. `desktop/tools/components.test.ts` holds each to those numbers, or to the size its
   table holds it at, which may go down and never up.
4. **Replacing means deleting.** The change that brings a part moves every caller onto it and
   deletes what it replaces. There are never two ways to do one thing.
5. **What a part owns can't be hand-rolled elsewhere**, and a guard says so: a listbox's role and
   `aria-activedescendant` only in `Listbox`, a tab list's and its tabs' roles only in `Tabs`, a
   `<kbd>` only in `Keys`, money and days only through `Money` and `Day`, a media query's width
   only the narrow one, a size only a type token.
6. **Every part shows on one sheet** in each of its states, light and dark, which the capture
   script shoots, so a change to a part is seen everywhere it lands. The sheet (`desktop/sheet/`)
   is built for tests only, into `sheet-out/`, opened by its own entry, and never packaged.

| Part | States | Used by |
|---|---|---|
| `Keys` | A cap a key, the same on every surface: a line icon in the ink around it, the face's outline with the skirt's under it; a word's letter smaller (Ctrl, Shift, Enter, Esc, Delete), a letter's the whole cap; or one key of its own | Buttons, places, rows, the composer, the palette |
| `Icon` | One of Tabler's outline icons (`renderer/icons/`, MIT), drawn in the ink around it; decorative, so what it sits in says what it means | Hints, the sidebar |
| `Hint` | A key's cap, then an icon for what it does; the word kept for a screen reader. No icon where what it sits by says it already (`← All rates`). At a row's end, or smaller beside the cell it acts on (R's refile, after To's path; on an open row, after the card's into chip instead) | Rows, the spend card, the guessed rates' popover |
| `Button` | Rest, hover, focus, pressed, disabled; primary, plain or quiet; danger in the error's colour; with an action's keycap or a key of its own | Everywhere; one primary per place at most |
| `Money`, `Day` | An amount with its code when it isn't the home currency, or always where a balance says it; in a column, a slot for its code and a whole currency's cents held blank; a sign that reads without colour; a short date with the year quiet | Everywhere |
| `Path` | The root's initial in a square tinted by kind of account, standing in for its word (`l cibc:visa`), and equity's `q`, since `e` is expenses'; a screen reader hears the word; colons kept and quiet; the last part at 500. A picker's trail spells the root out | Rows, chips, pickers, the trail, Accounts, Reports |
| `Listbox` | Windowed, keyboard, active option; a tree's rows at their levels, open or closed; empty | The ledger, Accounts, Reports, pickers, the palette |
| `Row` | Rest; hover a lighter step; selected in a focused list (tint, accent edge, its keys as `Hint`s at its end, the last cell cut short before them; a path's tag lifted onto the card colour so the tint doesn't wash it out); selected elsewhere (plain tint); being rewritten (●); landed where it lands (the selection tint and the accent edge, fading; a row selected as it lands, an accent ring round it, fading); on glass, no rule, and a band's row filled only under its band | Every list |
| `Band` | A day, or a root of accounts by its `Path`, with what its rows come to, saying its code on Accounts, and the day's balance checks beside its net; on glass, tinted darker and blurring the rows that pass under | The ledger, the batch, Accounts, Reports |
| `Card` | Attached to its row and lifted with it: the list's full width, a space below the row above, radius 9px, the accent ring; a foot band for where it came from and the actions | The ledger, Reports' spends |
| `Field` | Its label (and a keycap), the control (an input, a select, or what it says as an output), and under it what was typed means or why it was refused; in figures for an amount or a day; a checkbox, for now, where a setting is on or off. A text input is no box: the band behind its text over a 2px dotted line in the border's colour; focused, the line solid in the accent and heavier; refused, the line red, dotted or solid. A select keeps its box | Accounts' pane, Settings, the guessed rates' popover |
| `Fold` | A question folded away, its summary a plain button with a chevron asking it; opened, the chevron turns and what answers it (a field, or words and buttons) unfolds under it in a `Well`, what holds it growing with it; closed again, it wasn't asked, unless its caller keeps what was answered and says it in the summary, as the Import place's groups do (Accounts' fold forgets them) | Accounts' pane, `FetchRates`, the Import place's groups |
| `Well` | A section set into what holds it, to be taken on by itself: a hard edge, faint top and left, bottom and right halfway to a control's border; no shadow | A `Fold`'s answer |
| `Pane` | Beside its list, a rule at its start, a heading and what's selected; below the narrow width it slides over the list with a way back; its last part takes the height under the heading, a list there scrolling itself | Accounts, the Currencies tab |
| `Tabs` | A place's views across its top: the chosen one a folder open onto the work, capped in the accent laid over the background (70% in light, 60% in dark, 3:1 on it); the others muted, the band under the pointer; ← → move and choose, Home and End; the place's title heard, not shown | Accounts |
| `Chip` | Rest (the band over a 2px dotted line, as a `Field`'s text input), hover, focus, changing (it becomes its own editor, as wide as what's in it, its line solid in the accent and heavier), refused (the line red), just saved (an accent flash, a tick), locked (a dashed box, no line) | The card's sentence |
| `Popover` | Opaque and edged in the accent, or glass with glass's edge where the place asks for it; fades in 4px down | Pickers, the date list, the guessed rates' popover, the rates a figure used, a transaction shown from its row, the toast |
| `Tooltip` | A control's name, and its shortcut's caps when it has one, or what a Reports figure that opens says of its rates, beside the pointer and following it; flipped and slid to stay in the window. It waits 600ms for the first, then shows at once for the next within 500ms; at once from the keyboard, beside the control; gone on leave or press. Popover's look at the small type; for the eye, so a screen reader hears the control's own label, a figure its amount | The sidebar, Reports' tree figures |
| `Notice` | Under a place's header or its tabs, where you were looking; an action and ✕; stays until acted on | Every place |
| `Toast` | Words and ✕ on glass at the window's foot, centred, for what a choice did that shows nowhere else; gone after 4 seconds, held while the pointer or the cursor is on it; heard, never taking the cursor. An ask puts Yes and Not now in place of ✕ and waits for its answer: the app's one way to offer a setting where you are. What stopped something is a `Notice` | Always allow, Fix guessed rates with nothing to fix, the home currency offered with a first account |
| `Empty` | Shows what to do rather than saying it: an example, a drop target, the composer open. Where something is still to come, the app's one line for it, `copy.app.underConstruction` | Every list, the palette, a tab still to come |

| The ledger's, in `ledger/` | States | Used by |
|---|---|---|
| `Postings` | Shown or hidden; a balance check per currency, Copy, the transaction as text with a root per kind | The card |
| `PathPicker` | A text input drawn as a `Field`'s, except in the composer, whose part draws it; opens on focus at the current level; letters in order anywhere in the path; last used first; a trail you can click at every level; Create last | The composer, chips, Refile, Accounts |
| `FetchRates` | Lookup on: Fetch rates and its globe, Fetching… while a fetch waits; off: Fetch rates? and its globe; given onask, a button whose ask the caller draws (the guessed rates' popover: `FetchAsk` filling it with what a fetch sends, Allow this once, Always allow and Nevermind), otherwise a `Fold` saying what a fetch sends and to whom, then Allow this once and Always allow, which turns lookup on first; every button disabled while a write or a fetch waits | The guessed rates' popover, a currency's day rates |

**Focus** is a 2px accent ring outside the control, except a text field (a `Field`'s, a chip being changed, the path picker, a composer part), whose own line turns solid in the accent instead. The palette's search keeps neither: the cursor is always in it. Every control has a hover state.

### Writing and changing

- **The composer** opens with + New or Ctrl+N as a line above the ledger's headings, which name
  the list's columns and not its parts, lifted: an accent ring, a
  New pill, Done with its Esc key. Its parts are in the order you think of them: From, Date,
  Amount, Description, To. Each is a text field, dotted underneath, showing its word until filled; the one being typed in
  sits on the band, its line solid in the accent; the next carries its Tab key, its line darker; a
  refused part is underlined red with two words of why. The first time, the words
  are examples in the format to type. It knows the ledger, so it sits beside the card in
  `desktop/renderer/`, not among the parts, and its look is in its own file until it is drawn
  from them.
- **It writes a batch.** Enter saves the line, which drops into the batch under the composer, and
  a fresh line keeps From and the date. A line dated in the past carries its date as a chip. Esc
  closes it, and each row goes to its day, lit where it lands.
- **Details** open with Enter as a sentence of chips, each chip where you change that part, and
  **a change from a chip saves at once**: undo takes it back. Where it came from and the actions
  sit at the foot; P shows the postings with a balance check per currency.
- **Refile** is R on a selected row: the path picker, for To. On an open row it opens the card's into
  chip instead, so To is changed in one place and its list never starts inside the row.
- **Ctrl+K** lists every action in `desktop/shared/actions.ts`, under headings, with its keys.

### Motion

Quick, and horizontal or a short drop. Changing place is instant. Nothing moves more than 40px,
and nothing moves under a number you are reading. A wash changes colour, never position.

| What happens | How it moves | Time |
|---|---|---|
| Details open | Unfold from their row | 160ms |
| A fold opens | Grows to what it holds, easing out, what holds it growing with it; the `Well` fades in 4px down | 160ms |
| A picker opens | Fades in 4px down | 120ms |
| The palette opens | Fades in from 98% | 160ms |
| A line is saved in the batch | Drops 38px into it; the fresh line fades in | 420ms, 250ms |
| The batch closes | Each row lit where it lands | 2.4s |
| A transaction is shown from another place | Its row lit where it lands | 2.4s |
| A chip is saved | An accent flash, then a tick | 1.4s |
| An import row is confirmed | 40px right, faded by halfway, then folds | 500ms |
| A tooltip shows | Fades in where it is, after the pointer rests 600ms, or at once from the keyboard or just after another | 120ms |
| The sidebar collapses or expands | Its width slides, easing out; the words and caps fade under it | 150ms |

With `prefers-reduced-motion`, nothing moves: what would have is there at once, and a wash is a
one-second tint.

### Where delight lives

Feedback, flair and quick motion, and words most of all. Never sound: a sound you didn't expect
startles.

- **The techy side stays**: account paths with their colons, keycaps on everything, the postings
  as text.
- **A transaction says what happened**: the row reads From, Amount, To, and the card is a sentence.
- **It shows in the moments you finish something**: a line dropping into the batch, rows landing
  on their day, a chip's flash, the card's accent ring, a statement's "All
  sorted".
- **It stays out of the way of the numbers**: nothing animates on scroll, on a change of place
  (but the row it sends you to lights where it lands), or over an amount you are reading.

## It is a desktop app

The current app was a website dressed as a program. This one is a program, so it behaves like
the other windows on the machine before it has any look of its own.

- **The case is the OS's.** The window uses the frame the operating system draws: its
  titlebar, its controls, its resizing and tiling. The app draws no chrome of its own, and its
  menu bar is the OS's application menu. Personality goes into the work and the themes, never
  into a costume frame.
- **Every action is in the menu, with its shortcut.** One list of actions
  (`desktop/shared/actions.ts`) feeds the menu, the hints beside buttons and the palette (Ctrl+K), so a
  shortcut is never in one place and missing from another. The palette lists every action the
  window carries out, under Actions, Go to and Settings, found by the letters typed in order;
  Electron's own (cut, copy, paste, zoom, quit) stay in the menu. A packaged build has no Reload and no
  developer tools.
- **Places down the left**: Ledger, Accounts, Reports, Import and Settings, each with its
  shortcut, in the order they're listed. A place stays open while another shows,
  so going somewhere else loses nothing half-typed. Below the narrow width they go across the
  top.
- **Picking is typing.** A field that takes one of a list (From) filters it by the letters typed,
  in order, without regard to case. Down lists them all, the arrows move, Enter picks without
  sending the form, and Escape puts back what was there. Leaving it without picking puts back
  what was there too, unless what's typed names one exactly. Left empty, it means its default.
  Where a new one can be made (To), a name I haven't used is the last option, "Create …", and is
  made only when that is picked, once the form is saved. Each option says what kind of thing it
  is when the list mixes kinds, as To mixes categories and my accounts.
- **Any width the window allows works.** Half a screen beside a bank statement is a normal way
  to use it, and the minimum size is a layout, not a clipping.
- **Zoom is the person's.** Ctrl+= and Ctrl+− work everywhere, and nothing breaks at 200% or at
  fractional scaling.
- **Nothing is fetched behind my back.** Fonts, icons and themes ship inside the app, and it
  opens with the network off. It makes two requests. Published rates, from the guessed rates'
  popover or a currency's day rates, both through `FetchRates`: it says first what it sends and
  to whom, and sends nothing until I allow it; Always allow in one holds in the other. And once
  at each launch, whether a newer version is out, from GitHub: on until I turn it off in
  Settings, which says what it sends and to whom, and nothing is downloaded until I choose
  Update and restart. The window shows once the page is ready, on the theme's background colour,
  so a launch never flashes white.
- **It reopens where it was left**: the window's size and place, and in time the screen and
  anything half-typed.
- **The OS's furniture where it has some.** Native file and message dialogs (they order their
  buttons the platform's way), a file dropped on the window, and the clipboard both ways: a
  table copies as tab-separated text, so it pastes into a spreadsheet.
- **The person's settings win.** `prefers-reduced-motion`, `prefers-contrast` and
  `forced-colors` override any theme.
- **Linux first.** It is packaged for Linux first. macOS follows its platform through
  `CmdOrCtrl` and native dialogs, not through a second design.

## Undo

Undo takes back the last change to the ledger, whatever it was, so nothing needs an "are you
sure?". These rules hold for every kind of change, now and later; `desktop/main/undo/steps.test.ts`
and `desktop/e2e/undo.e2e.ts` hold the ones a test can.

1. **One step is one thing you did.** Writing a spend, saving an edit, removing one, Ctrl+S across
   three drafts, an import, a category set on forty rows: each is one step, and undo never takes
   back half of one.
2. **Undo moves forward, never back.** It writes the earlier versions again as new versions: a
   tombstone for something new, the earlier version for an edit, the live one for a removal.
   Nothing is erased, so history and sync see just another change.
3. **Undo never overwrites anything newer.** If any document in the step has changed since, from
   another device or anything else, the undo is refused whole and says why, and the step leaves
   the history. Versions are compared, never bodies.
4. **One history per session, newest first.** Undo goes back in order, and a new change clears
   redo. Quitting clears the history; going further back is the ledger's history of versions.
5. **The menu names the step:** "Undo remove Coffee", "Undo save 3 spends", and is greyed out
   with nothing to undo. Every kind of step has its words in `desktop/copy/steps.ts`.
6. **Redo** is Ctrl+Shift+Z, and Ctrl+Y on Windows and Linux, under the same rules.
7. **You see what came back.** After an undo or redo, the list selects what changed. If it
   changed in another place, that place shows.
8. **Typing comes first.** Ctrl+Z undoes a field's typing only if you've typed in that field since
   you entered it; otherwise it undoes the ledger. A draft isn't a step; saving it is.
9. **Only changes to the ledger are steps.** Selecting, scrolling, exporting, zoom and settings
   aren't, and don't clear the history.
10. **Taking back something older is a command, not an undo.** Undoing an import from its list, or
    restoring an earlier version, is a new step, which Ctrl+Z can take back in turn. Changes
    from another device never go on the history.

## Themes

The desktop app can have themes, colours to start with.

- **A theme changes the colours, never the hierarchy.** An element sits on the same rung of the
  lightness ladder in every theme, as the current app's ladder already requires of light and
  dark (`frontend/DESIGN.md` §5). That app's first dark theme kept every colour of the palette it
  borrowed and lost every relationship, which is the failure this rule is for.
- **Colours are tested, not reviewed.** One tokens file declares every colour. A contract of
  plain functions checks ink (4.5:1 for text, 3:1 for graphics) and surfaces (each step at least
  ΔL 0.04, and within 2x across schemes), and a guard fails a colour declared anywhere else
  (`desktop/shared/theme/contract.ts`, held to by `desktop/renderer/tokens.test.ts`).
  Every built-in theme passes them in a test, and a theme you make will pass them as you make it.
- **Money is not themed, and neither are the kinds of account.** The colours for money in and
  out, for an error, for what is still to fix (the caution's orange, apart from the error's
  red), and for each root (assets, liabilities, expenses, income) stay fixed in
  every theme, and none of them carries a meaning alone: a sign reads without colour, and a root
  shows its initial.
- **A theme belongs to the machine, not the ledger.** It lives in the app's settings, never in
  the ledger file.
- **A theme is a few inputs, not a stylesheet**: light or dark, a neutral hue and chroma, an
  accent hue. The app places them on the ladder and derives every colour (`deriveTokens`), and
  `tokens.css` holds the built-ins' colours as `bun run themes` writes them, never by hand. There
  are no public CSS variables the way Obsidian has them.
- **Built-ins first, your own later.** The app ships a few built-in themes, each stored as those
  inputs. Making your own is a picker over the same inputs, and it comes later.
- **The built-ins are Catppuccin Latte and Catppuccin Mocha**, and following the system picks
  between them. Each has its flavour's own neutral (Latte hue 264, chroma 0.010; Mocha hue 284,
  chroma 0.027) and mauve for its accent (hue 297 in light, 305 in dark). Our ladder, not the
  flavour's palette, fixes the rest: Catppuccin Latte's soft ink and vivid mauve come out darker
  here, while Mocha is within a shade of its own.

## What the current app taught

Nothing in the current app's design binds the rewrite. A rule is adopted by naming it and
writing it here, short, with a test where it can have one, as Parts does with that app's rule
for reusing components. What is worth adopting, and what stays behind:

| Worth adopting | Stays behind |
|---|---|
| Tokens as a contract, held by tests | The 2003 case and its costume controls |
| An accent as a hue on fixed rungs | Lucida Grande, which Linux doesn't have |
| Money and status as two vocabularies | A theme made by swapping a palette |
| One `Sheet` geometry, day bands over rows | Layouts sized only for a wide window |
| The keyboard, focus and latency laws (§4) | Errors in toasts that vanish in a bar nobody watches |
| One part per job; replacing means deleting | A design document too long to read |

That last one is why this document stays short and why its rules live in tests wherever they
can.
