import { describe, expect, test } from 'vitest'
import { copy } from '.'

describe('the words for an import', () => {
  test('says the rows written and left to sort', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 2, skipped: 0, other: 0 })).toBe(
      'july.csv: 2 rows written into wise:czk, 2 left to sort',
    )
  })

  test('says one row written', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 1, skipped: 0, other: 0 })).toBe(
      'july.csv: 1 row written into wise:czk, 1 left to sort',
    )
  })

  test('says nothing new when rows were there already', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 0, skipped: 2, other: 0 })).toBe(
      'july.csv: nothing new written into wise:czk. 2 rows were there already',
    )
  })

  test('says how many rows were imported before and nothing saved yet', () => {
    expect(copy.imports.preview.someKnown('july.csv', 3, 1)).toBe(
      'july.csv: 3 rows, 1 imported before, nothing saved yet',
    )
  })

  test('says one row was imported before when nothing new is left', () => {
    expect(copy.imports.preview.nothingNew('july.csv', 1)).toBe(
      'july.csv: nothing new, 1 row was imported before',
    )
  })

  test('says several rows were imported before when nothing new is left', () => {
    expect(copy.imports.preview.nothingNew('july.csv', 2)).toBe(
      'july.csv: nothing new, 2 rows were imported before',
    )
  })

  test('lists written, skipped and other rows together', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 1, skipped: 1, other: 1 })).toBe(
      'july.csv: 1 row written into wise:czk, 1 left to sort. 1 row was there already. 1 row in another currency was left out',
    )
  })

  test('says nothing new when every row is in another currency', () => {
    expect(copy.imports.written('july.csv', 'wise:czk', { written: 0, skipped: 0, other: 2 })).toBe(
      'july.csv: nothing new written into wise:czk. 2 rows in another currency were left out',
    )
  })

  test('says the date words with the named-month form', () => {
    expect(copy.imports.lines.date(2, '14/07/2026')).toBe(
      'Line 2: “14/07/2026” isn’t a date I can read. Dates go year first, like 2026-07-14, or day, month and year, like 14 Jul 2026',
    )
  })

  test("says the switch's label and note", () => {
    expect(copy.imports.liability.label).toBe('Import as what I owe')
    expect(copy.imports.liability.note).toBe(
      'On, an amount above zero is money out, as a card’s statement writes it',
    )
  })

  test('says a currency is suggested from the one account beside Into', () => {
    expect(copy.imports.to.suggested('CAD')).toBe('Suggested: the one CAD account beside Into')
    expect(
      copy.imports.rows.suggested([
        { currency: 'CAD', name: 'wise:cad' },
        { currency: 'EUR', name: 'wise:eur' },
      ]),
    ).toBe('Suggested: CAD into wise:cad and EUR into wise:eur')
  })

  test('names the confirm button with the account', () => {
    expect(copy.imports.confirm('wise:czk')).toBe('Import into wise:czk')
  })

  test('says left to sort with the count', () => {
    expect(copy.imports.list.left(2)).toBe('2 left to sort')
    expect(copy.imports.list.left(1)).toBe('1 left to sort')
  })

  test('writes the account and what is left with a dot', () => {
    expect(copy.imports.opened.line('wise:czk', '2 left to sort')).toBe('wise:czk · 2 left to sort')
  })

  test('gives the bug-only refusals the try-again words', () => {
    expect(copy.errors.codes.STATEMENT_UNREADABLE).toBe('Something went wrong. Try again.')
    expect(copy.errors.codes.ACCOUNT_NOT_LOCKED).toBe('Something went wrong. Try again.')
  })

  test('adds the left-out count to a preview summary', () => {
    expect(copy.imports.preview.withNeither('typed.csv: 2 rows, nothing saved yet', 1)).toBe(
      'typed.csv: 2 rows, nothing saved yet. 1 row left out for what it says',
    )
  })

  test('says two rows are left out for what they say', () => {
    expect(copy.imports.preview.withNeither('typed.csv: 3 rows, nothing saved yet', 2)).toBe(
      'typed.csv: 3 rows, nothing saved yet. 2 rows left out for what they say',
    )
  })

  test('says why a row whose status didn’t go through or is blank won’t be written', () => {
    expect(copy.imports.preview.notThrough('HELD')).toBe(
      '“HELD” didn’t go through: it won’t be written',
    )
    expect(copy.imports.preview.notThrough('')).toBe('No status: it won’t be written')
  })

  test('says a column of too many words can’t be sorted', () => {
    expect(copy.imports.status.more('Description', 12)).toBe(
      '“Description” holds more than 12 words, too many to sort',
    )
  })

  test('says why a row whose word is neither won’t be written', () => {
    expect(copy.imports.preview.neither('NEUTRAL')).toBe(
      '“NEUTRAL” is neither money out nor in: it won’t be written',
    )
    expect(copy.imports.preview.neither('')).toBe(
      'No word for money out or in: it won’t be written',
    )
  })

  test('says which lines stop the import and what to do', () => {
    expect(copy.imports.stops([[14]])).toBe('Can’t import: cut line 14; add it by hand')
    expect(copy.imports.stops([[9], [7], [4]])).toBe('Can’t import: cut lines 9, 7, 4; add by hand')
    expect(copy.imports.stops([[139], [127], [114]])).toBe(
      'Can’t import: cut lines 139, 127, 114; add by hand',
    )
    expect(copy.imports.stops([[6], [5], [4], [3], [2]])).toBe(
      'Can’t import: cut lines 6, 5, 4 and 2 more; add by hand',
    )
  })

  test('names every line of a row spanning lines, capping by whole rows', () => {
    expect(copy.imports.stops([[5, 4]])).toBe('Can’t import: cut lines 5, 4; add by hand')
    expect(copy.imports.stops([[12], [10], [8, 7], [3]])).toBe(
      'Can’t import: cut lines 12, 10, 8, 7 and 1 more; add by hand',
    )
    expect(copy.imports.stops([[9, 8, 7, 6], [3]])).toBe(
      'Can’t import: cut lines 9, 8, 7, 6 and 1 more; add by hand',
    )
    expect(copy.imports.stops([[7], [5, 4], [3, 2]])).toBe(
      'Can’t import: cut lines 7, 5, 4 and 2 more; add by hand',
    )
  })

  test('says the quotes on a line don’t match up', () => {
    expect(copy.imports.drop.quote('span.csv', 4)).toBe(
      'span.csv: the quotes on line 4 don’t match up',
    )
  })

  test('says whether a row waits, stops the import or is left out', () => {
    expect(copy.imports.preview.arrived('CZK')).toBe(
      'Money in that arrived in CZK, not in what was sent: it stops the import',
    )
    expect(copy.imports.preview.zero).toBe('A move of no money: it won’t be written')
    expect(copy.imports.preview.zeroFee).toBe('A move of no money with a fee: it stops the import')
    expect(copy.imports.preview.wordWaits('NEUTRAL')).toBe(
      '“NEUTRAL” is neither money out nor in: the import waits until it is answered',
    )
    expect(copy.imports.preview.wordWaits('')).toBe(
      'No word for money out or in: the import waits until it is answered',
    )
    expect(copy.imports.beside.word('SWAP')).toBe('“SWAP” is neither money out nor in yet')
    expect(copy.imports.beside.word('')).toBe('No word for money out or in yet')
    expect(copy.imports.preview.other('EUR', 'CZK')).toBe(
      'In EUR, and this account holds CZK: the import waits for an account in EUR',
    )
  })

  test('says how many rows were left out for their word', () => {
    expect(
      copy.imports.written('typed.csv', 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
        neither: 1,
      }),
    ).toBe(
      'typed.csv: 2 rows written into wise:czk, 2 left to sort. 1 row was left out for what it says',
    )
  })

  test('lists the other-currency and neither counts after the known rows', () => {
    expect(
      copy.imports.written('july.csv', 'wise:czk', {
        written: 0,
        skipped: 1,
        other: 1,
        neither: 2,
      }),
    ).toBe(
      'july.csv: nothing new written into wise:czk. 1 row was there already. 1 row in another currency was left out. 2 rows were left out for what they say',
    )
  })

  test('says two mixed-currency codes with and', () => {
    expect(copy.imports.mixed.stop('Currency', ['CZK', 'EUR'], 'CZK')).toBe(
      '“Currency” holds CZK and EUR, and Currency is None, so every row would go in as CZK',
    )
  })

  test('says three mixed-currency codes with commas and and', () => {
    expect(copy.imports.mixed.stop('Target currency', ['CAD', 'EUR', 'CZK'], 'CAD')).toBe(
      '“Target currency” holds CAD, EUR and CZK, and Currency is None, so every row would go in as CAD',
    )
  })

  test('pins the words for what a row paid and a bad paid code', () => {
    expect(copy.imports.columns.paid).toBe('Target amount')
    expect(copy.imports.columns.noPaid).toBe('None, no row has a target amount')
    expect(copy.imports.columns.paidIn).toBe('Target currency')
    expect(copy.imports.columns.noPaidIn).toBe('None, so Target amount isn’t read')
    expect(copy.imports.preview.paid).toBe('Paid')
    expect(copy.imports.lines.currency(5, 'XYZ')).toBe('Line 5: “XYZ” isn’t a currency code I know')
  })

  test('names a column used by another picker, and not one of its own name', () => {
    expect(copy.imports.columns.usedBy('Date', 'Date')).toBe('Date')
    expect(copy.imports.columns.usedBy('date', 'Date')).toBe('date')
    expect(copy.imports.columns.usedBy('Charge', 'Fee')).toBe('Charge, used by Fee')
  })

  test('pins the words for the answers on steps 3 and 4', () => {
    expect(copy.imports.setup.allHeld('CZK')).toBe('Every row is in CZK, with no fees')
    expect(copy.imports.setup.rest).toBe('Read no fees and nothing paid in another currency')
    expect(copy.imports.setup.notOffered('Currency', ['CAD', 'CZK'], 'CZK')).toBe(
      '“Currency” holds CAD and CZK, so I can’t tell every row is in CZK',
    )
    expect(copy.imports.setup.everyRow).toBe('Every row counts')
    expect(copy.imports.preview.moveUnread).toBe(
      'A move, and Target amount isn’t read, so I can’t tell where it went',
    )
  })

  test('pins the fee’s words', () => {
    expect(copy.imports.columns.fee).toBe('Fee')
    expect(copy.imports.columns.noFee).toBe('None, no fee is read')
    expect(copy.imports.columns.feeIn).toBe('Fee in')
    expect(copy.imports.columns.noFeeIn).toBe('None, every fee is in the account’s currency')
    expect(copy.imports.fee.label).toBe('The fee is')
    expect(copy.imports.fee.choose).toBe('Choose')
    expect(copy.imports.fee.top).toBe('On top of the amount')
    expect(copy.imports.fee.part).toBe('Part of the amount')
    expect(copy.imports.preview.fee).toBe('Fee')
    expect(copy.imports.preview.feeOther('EUR', 'CZK')).toBe(
      'Its fee is in EUR, and this account holds CZK: it stops the import',
    )
    expect(copy.imports.lines.fee(5, '61.40')).toBe(
      'Line 5: the fee “61.40” isn’t less than the amount it is part of',
    )
    expect(copy.imports.feeFor('Bakery')).toBe('Fee for Bakery')
  })

  test('says the rows and their fees written and left to sort', () => {
    expect(
      copy.imports.written('f.csv', 'wise:czk', { written: 3, skipped: 0, other: 0, fees: 3 }),
    ).toBe('f.csv: 3 rows written into wise:czk with 3 fees, 3 left to sort')
  })

  test('says the rows written with one joined to a transfer', () => {
    expect(
      copy.imports.written('chequing.csv', 'bank:chequing', {
        written: 2,
        skipped: 0,
        other: 0,
        joined: 1,
      }),
    ).toBe(
      'chequing.csv: 2 rows written into bank:chequing with 1 joined to a transfer, 1 left to sort',
    )
  })

  test('says the rows written with two joined to transfers', () => {
    expect(
      copy.imports.written('chequing.csv', 'bank:chequing', {
        written: 3,
        skipped: 0,
        other: 0,
        joined: 2,
      }),
    ).toBe(
      'chequing.csv: 3 rows written into bank:chequing with 2 joined to transfers, 1 left to sort',
    )
  })

  test('says a move and a joined row together, and neither when joined is zero or left out', () => {
    expect(
      copy.imports.written('chequing.csv', 'bank:chequing', {
        written: 3,
        skipped: 0,
        other: 0,
        moves: 1,
        joined: 1,
      }),
    ).toBe(
      'chequing.csv: 3 rows written into bank:chequing with 1 move and 1 joined to a transfer, 1 left to sort',
    )
    const main = copy.imports.written('chequing.csv', 'bank:chequing', {
      written: 3,
      skipped: 0,
      other: 0,
      moves: 1,
    })
    expect(
      copy.imports.written('chequing.csv', 'bank:chequing', {
        written: 3,
        skipped: 0,
        other: 0,
        moves: 1,
        joined: 0,
      }),
    ).toBe(main)
  })

  test('says how many rows may be a transfer', () => {
    expect(copy.imports.joins.waiting(1)).toBe('1 row may be a transfer')
    expect(copy.imports.joins.waiting(8)).toBe('8 rows may be transfers')
  })

  test('says a transfer no row in the file matches, sent or arrived, and who counts it twice', () => {
    expect(
      copy.imports.joins.missingIn(
        'wise:cad',
        '500.00 CAD',
        'bank:chequing',
        'Fri 3 Jul',
        'bank:chequing',
      ),
    ).toBe(
      'No row in this file matches wise:cad’s transfer of 500.00 CAD to bank:chequing, sent Fri 3 Jul. If the file shows it at another amount, or more than a week later, bank:chequing counts it twice.',
    )
    expect(
      copy.imports.joins.missingOut(
        'wise:cad',
        '500.00 CAD',
        'bank:chequing',
        'Mon 6 Jul',
        'wise:cad',
      ),
    ).toBe(
      'No row in this file matches wise:cad’s transfer of 500.00 CAD to bank:chequing, which arrived Mon 6 Jul. If the file shows it at another amount, or more than a week earlier, wise:cad counts it twice.',
    )
  })

  test('says how many transfers match no row, with See it or See them', () => {
    expect(copy.imports.joins.count(1)).toBe('1 transfer matches no row in this file')
    expect(copy.imports.joins.count(2)).toBe('2 transfers match no row in this file')
    expect(copy.imports.joins.see(1)).toBe('See it')
    expect(copy.imports.joins.see(2)).toBe('See them')
  })

  test('says one row with one fee written', () => {
    expect(
      copy.imports.written('f.csv', 'wise:czk', { written: 1, skipped: 0, other: 0, fees: 1 }),
    ).toBe('f.csv: 1 row written into wise:czk with 1 fee, 1 left to sort')
  })

  test('says one fee written when no purchase was new', () => {
    expect(
      copy.imports.written('f.csv', 'wise:czk', { written: 0, skipped: 2, other: 0, fees: 1 }),
    ).toBe('f.csv: 1 fee written into wise:czk. 2 rows were there already')
  })

  test('pins the move’s words', () => {
    expect(copy.imports.direction.move).toBe('A move is')
    expect(copy.imports.direction.noMove).toBe('None, no row is a move')
    expect(copy.imports.preview.arrives).toBe('Arrives as')
    expect(copy.imports.preview.moveNone('USD')).toBe(
      'Moves to USD, and no account is picked for USD: the import waits for one',
    )
    expect(copy.imports.preview.moveWithin('CZK')).toBe('Moves to another account in CZK')
    expect(copy.imports.preview.moveUnread).toBe(
      'A move, and Target amount isn’t read, so I can’t tell where it went',
    )
    expect(copy.imports.moves.row('To savings', 'Sun 5 Jul', '200.00 CZK')).toBe(
      'Where 200.00 CZK on Sun 5 Jul, “To savings”, went',
    )
    expect(copy.imports.moves.waiting(1)).toBe('Say where 1 move went')
    expect(copy.imports.moves.waiting(2)).toBe('Say where 2 moves went')
    expect(copy.imports.moves.unread(1)).toBe('Can’t place 1 move')
    expect(copy.imports.moves.unread(3)).toBe('Can’t place 3 moves')
    expect(copy.imports.moves.first).toBe('Go to the first')
    expect(copy.imports.moves.wentTo).toBe('Went to')
    expect(copy.imports.moves.noOther('CZK')).toBe(
      'No other account holds CZK yet. Add one with Add account',
    )
    expect(copy.imports).not.toHaveProperty('move')
    expect(copy.imports.preview).not.toHaveProperty('moveOther')
  })

  test('says the rows with a move and its fee written and left to sort', () => {
    expect(
      copy.imports.written('move.csv', 'wise:czk', {
        written: 3,
        skipped: 0,
        other: 0,
        neither: 1,
        moves: 1,
        fees: 1,
      }),
    ).toBe(
      'move.csv: 3 rows written into wise:czk with 1 move and 1 fee, 2 left to sort. 1 row was left out for what it says',
    )
  })

  test('says two moves written with none left to sort', () => {
    expect(
      copy.imports.written('move.csv', 'wise:czk', {
        written: 2,
        skipped: 0,
        other: 0,
        moves: 2,
      }),
    ).toBe('move.csv: 2 rows written into wise:czk with 2 moves, 0 left to sort')
  })
})

describe('the per-currency list and its words', () => {
  test('pins the list’s words', () => {
    expect(copy.imports.to.label).toBe('Each currency’s account')
    expect(copy.imports.to.row('CAD')).toBe('CAD into')
    expect(copy.imports.to.noAccount('USD')).toBe(
      'No account holds USD yet. Add one with Add account',
    )
    expect(copy.imports.to.picksStay).toBe(', and what you picked here stays')
    expect(copy.imports.waits.accounts(['USD'])).toBe(
      'USD needs an account before anything is imported',
    )
    expect(copy.imports.waits.accounts(['EUR', 'USD'])).toBe(
      'EUR and USD need an account before anything is imported',
    )
  })

  test('joins account names with and', () => {
    expect(copy.imports.accounts(['wise:czk'])).toBe('wise:czk')
    expect(copy.imports.accounts(['wise:czk', 'wise:cad'])).toBe('wise:czk and wise:cad')
    expect(copy.imports.accounts(['wise:czk', 'wise:cad', 'wise:eur'])).toBe(
      'wise:czk, wise:cad and wise:eur',
    )
  })

  test('says the rows written into each account', () => {
    expect(
      copy.imports.written(
        'each.csv',
        copy.imports.accounts(['wise:czk', 'wise:cad', 'wise:eur']),
        { written: 6, skipped: 0, other: 1, neither: 0, fees: 1 },
      ),
    ).toBe(
      'each.csv: 6 rows written into wise:czk, wise:cad and wise:eur with 1 fee, 6 left to sort. 1 row in another currency was left out',
    )
  })

  test('says the whole file written into every account', () => {
    expect(
      copy.imports.written(
        'whole.csv',
        copy.imports.accounts(['wise:czk', 'wise:cad', 'wise:eur']),
        {
          written: 9,
          skipped: 0,
          other: 1,
          neither: 2,
          fees: 6,
          moves: 5,
        },
      ),
    ).toBe(
      'whole.csv: 9 rows written into wise:czk, wise:cad and wise:eur with 5 moves and 6 fees, 4 left to sort. 1 row in another currency was left out. 2 rows were left out for what they say',
    )
  })
})

describe('the words for a file the import waits on', () => {
  test('says the money question, the yes, the word and its count, and the no-money answer', () => {
    expect(copy.imports.waits.side(false, 2)).toBe('Every row would be money in. Is that right?')
    expect(copy.imports.waits.side(false, 1)).toBe('The one row would be money in. Is that right?')
    expect(copy.imports.waits.side(true, 2)).toBe('Every row would be money out. Is that right?')
    expect(copy.imports.waits.side(true, 1)).toBe('The one row would be money out. Is that right?')
    expect(copy.imports.yes).toBe('Yes, that’s right')
    expect(copy.imports.waits.word('NEUTRAL', 3, 0)).toBe(
      '3 rows say “NEUTRAL”, which isn’t money in or out yet',
    )
    expect(copy.imports.waits.word('NEUTRAL', 1, 0)).toBe(
      '1 row says “NEUTRAL”, which isn’t money in or out yet',
    )
    expect(copy.imports.waits.word('NEUTRAL', 1, 1)).toBe(
      '1 row says “NEUTRAL”, which isn’t money in or out yet. 1 more word waits after it',
    )
    expect(copy.imports.waits.word('NEUTRAL', 2, 2)).toBe(
      '2 rows say “NEUTRAL”, which isn’t money in or out yet. 2 more words wait after it',
    )
    expect(copy.imports.waits.word('', 2, 0)).toBe('2 rows have no word for money in or out')
    expect(copy.imports.waits.word('', 1, 0)).toBe('1 row has no word for money in or out')
    expect(copy.imports.waits.word('', 1, 1)).toBe(
      '1 row has no word for money in or out. 1 more word waits after it',
    )
    expect(copy.imports.waits.noMoney('NEUTRAL', 1)).toBe('“NEUTRAL” moved no money')
    expect(copy.imports.waits.noMoney('NEUTRAL', 3)).toBe('“NEUTRAL” moved no money')
    expect(copy.imports.waits.noMoney('', 1)).toBe('It moved no money')
    expect(copy.imports.waits.noMoney('', 2)).toBe('They moved no money')
    expect(copy.imports.mixed.feeIn('Charge in', ['CZK', 'EUR'])).toBe(
      'Fee in is “Charge in”, which holds CZK and EUR, and Currency is None. Is that right?',
    )
  })

  test('says how many rows would be money in, with an example row', () => {
    expect(copy.imports.waits.mostlyIn(15, 17, 'Coffee', '12.50 CZK')).toBe(
      '15 of 17 rows would be money in, like Coffee 12.50 CZK. Is that right?',
    )
    expect(copy.imports.waits.mostlyIn(1, 2, 'Coffee', '12.50')).toBe(
      '1 of 2 rows would be money in, like Coffee 12.50. Is that right?',
    )
  })

  test('cuts a long example description to 24 characters', () => {
    expect(
      copy.imports.waits.mostlyIn(2, 3, 'LONG NAMED COFFEE PLACE ON THE CORNER', '4.50 CZK'),
    ).toBe('2 of 3 rows would be money in, like LONG NAMED COFFEE PLACE… 4.50 CZK. Is that right?')
    expect(copy.imports.waits.mostlyIn(2, 3, 'LONG NAMED COFFEE PLACES', '4.50 CZK')).toBe(
      '2 of 3 rows would be money in, like LONG NAMED COFFEE PLACES 4.50 CZK. Is that right?',
    )
  })

  test('cuts a long example description by characters, never inside one', () => {
    expect(
      copy.imports.waits.mostlyIn(2, 3, 'LONG NAMED COFFEE SHOP🍕 ON THE CORNER', '4.50 CZK'),
    ).toBe('2 of 3 rows would be money in, like LONG NAMED COFFEE SHOP🍕… 4.50 CZK. Is that right?')
    expect(copy.imports.waits.mostlyIn(2, 3, 'LONG NAMED COFFEE SHOP 🍕', '4.50 CZK')).toBe(
      '2 of 3 rows would be money in, like LONG NAMED COFFEE SHOP 🍕 4.50 CZK. Is that right?',
    )
  })

  test('quotes the amount alone for a row with no description', () => {
    expect(copy.imports.waits.mostlyIn(2, 3, '', '12.50 CZK')).toBe(
      '2 of 3 rows would be money in, like 12.50 CZK. Is that right?',
    )
  })
})

describe('the words for removing an import', () => {
  test('says how many rows sorted or renamed will go', () => {
    expect(copy.imports.remove.ask('july.csv', 1, ['wise:czk'])).toBe(
      '1 row you sorted or renamed will go with july.csv',
    )
    expect(copy.imports.remove.ask('july.csv', 3, ['wise:czk'])).toBe(
      '3 rows you sorted or renamed will go with july.csv',
    )
  })

  test('names the accounts a sorted removal will go from', () => {
    expect(copy.imports.remove.ask('each.csv', 1, ['wise:czk', 'wise:cad', 'wise:eur'])).toBe(
      '1 row you sorted or renamed will go with each.csv, from wise:czk, wise:cad and wise:eur',
    )
  })

  test('says what a removal took, and from which accounts', () => {
    expect(copy.imports.remove.done('each.csv', 7, ['wise:czk', 'wise:cad', 'wise:eur'])).toBe(
      'Removed each.csv: 7 rows from wise:czk, wise:cad and wise:eur',
    )
    expect(copy.imports.remove.done('aug.csv', 1, ['wise:czk', 'wise:eur'])).toBe(
      'Removed aug.csv: 1 row from wise:czk and wise:eur',
    )
  })

  test('asks before removing one row or several', () => {
    expect(copy.imports.remove.confirm(1)).toBe('Remove it too')
    expect(copy.imports.remove.confirm(3)).toBe('Remove them too')
  })
})
