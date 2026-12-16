// The rates popover's cards in Reports, in the built app: the sure rates a converted figure used,
// the cards a guessed figure lists, and the page each card opens.

import { randomUUID } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import { anAccount, aRate, MANUAL } from '../main/ledger/fixtures'
import {
  aHome,
  boxOf,
  daysAgo,
  descriptionOf,
  fetchThatAsks,
  focusedId,
  focusedLabel,
  goTo,
  launch,
  REPORT_TREE,
  shownDay,
  treeRow,
  twoFrames,
  writeInto,
} from './app'
import {
  aBorrowedWeek,
  allRates,
  aTypedWeek,
  aYenWeek,
  aYenWeekAndTheOneBefore,
  cardsIn,
  cardText,
  dayField,
  footButtons,
  guesses,
  nearestButton,
  openCard,
  openFigure,
  openSure,
  openUsed,
  rateField,
  savedUnder,
  selectUnsorted,
  textsOf,
  today,
  used,
  writeAndClose,
  writeRate,
  yenFromCash,
} from './rates'

describe('opening the rates a converted figure used', () => {
  test('a converted figure opens the same cards, in its home', async () => {
    const { page } = await aTypedWeek()

    const popover = await openUsed(page, 'shown')

    await expect
      .poll(() => popover.getByRole('heading', { level: 2 }).innerText())
      .toBe(copy.reports.cards.title('CAD'))
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })

  test('the change’s cards are the rate of each week, oldest first', async () => {
    const page = await aYenWeekAndTheOneBefore()

    await writeAndClose(await openFigure(page, 'before'), '0.0092')
    await writeAndClose(await openFigure(page, 'shown'), '0.0091')

    const popover = await openUsed(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0092' },
        { key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' },
      ])
  })

  test('a sure figure’s foot is Close, and no Fetch or nearest', async () => {
    const { page } = await aTypedWeek()

    const popover = await openUsed(page, 'shown')

    await expect.poll(() => textsOf(footButtons(popover))).toEqual([copy.reports.cards.close])
    expect(await fetchThatAsks(popover).count()).toBe(0)
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('Close on a sure figure shuts it and the tree takes the cursor', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await expect.poll(() => footButtons(popover).count()).toBe(1)

    await popover.getByRole('button', { name: copy.reports.cards.close }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('a typed rate’s page says the rate and that I typed it', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')

    await openSure(popover)

    await expect
      .poll(() => popover.locator('[data-label]').innerText())
      .toBe(`${copy.reports.guesses.rate('JPY', 'CAD', shownDay(today()))} 0.0091`)
    await expect
      .poll(() => popover.locator('[data-kind]').innerText())
      .toBe(copy.reports.guesses.page.title.mine)
  })

  test('a sure figure’s page has no foot', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')

    await openSure(popover)

    await expect.poll(() => footButtons(popover).count()).toBe(0)
  })

  test('a sure page says its rate in words, with no tile', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await expect.poll(() => popover.locator('[data-page] [data-label]').count()).toBe(1)
    expect(await popover.locator('[data-page] [data-rate]').count()).toBe(0)
  })

  test('a sure page takes the cursor on ← All rates', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await expect.poll(() => focusedId(page)).toBe('rates-back')
  })

  test('← All rates sits above a sure page’s card', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    const back = await boxOf(page, '[data-back]')
    const card = await boxOf(page, '[data-page]')

    expect(back.y).toBeLessThan(card.y)
  })

  test('← All rates on a sure page leaves the cursor on its card', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
  })

  test('Escape on a sure page closes the popover', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await openSure(popover)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  /** A home whose ledger has a yen and a euro spend on each of seven days, each rate typed. */
  function aWeekOfRates(): string {
    const home = aHome()
    const food = anAccount({ path: 'expenses:food', kind: 'category' })
    const yen = anAccount({ path: 'assets:cash:yen', kind: 'cash', currency: 'JPY' })
    const euro = anAccount({ path: 'assets:cash:eur', kind: 'cash', currency: 'EUR' })
    const spend = (date: string, from: string, amount: string, currency: string) => ({
      type: 'transaction' as const,
      id: randomUUID(),
      date,
      description: '',
      postings: [
        { accountId: from, amount: `-${amount}`, currency },
        { accountId: food.id, amount, currency },
      ],
      deletedAt: null,
      origin: MANUAL,
    })
    const docs: object[] = [food, yen, euro]
    for (let n = 1; n <= 7; n++) {
      const on = daysAgo(n)
      docs.push(
        aRate({ date: on, from: 'JPY', to: 'CAD', rate: '0.0091' }),
        aRate({ date: on, from: 'EUR', to: 'CAD', rate: '1.45' }),
        spend(on, yen.id, '1500.00', 'JPY'),
        spend(on, euro.id, '10.00', 'EUR'),
      )
    }
    writeInto(home, docs)
    return home
  }

  test('the rates scroll inside a popover shorter than them', async () => {
    const { page } = await launch(aWeekOfRates())
    await page.setViewportSize({ width: 1440, height: 360 })
    await goTo(page, 'Reports')

    await treeRow(page, 'expenses food').locator('[data-cell=change] [data-converted]').click()
    const popover = used(page)
    const body = popover.locator('[data-body]')

    await expect.poll(() => body.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true)
    await expect
      .poll(() =>
        body.evaluate((box) => {
          box.scrollTop = box.scrollHeight
          const cards = box.querySelectorAll('[data-card]')
          const last = cards[cards.length - 1]
          if (last === undefined) return false
          const card = last.getBoundingClientRect()
          const within = box.getBoundingClientRect()
          return card.top >= within.top - 1 && card.bottom <= within.bottom + 1
        }),
      )
      .toBe(true)
  })

  test('Escape closes it and the tree takes the cursor', async () => {
    const { page } = await aTypedWeek()
    const popover = await openUsed(page, 'shown')
    await expect.poll(() => popover.count()).toBe(1)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('G opens nothing on a converted figure', async () => {
    const { page } = await aTypedWeek()
    await selectUnsorted(page)
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=change] [data-converted]').count())
      .toBe(1)

    await page.keyboard.press('g')
    await twoFrames(page)

    expect(await used(page).count()).toBe(0)
    expect(await guesses(page).count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })
})

describe('the cards in a guessed figure’s popover', () => {
  test('the popover is titled with the home it converts to', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => popover.getByRole('heading', { level: 2 }).innerText())
      .toBe(copy.reports.cards.title('CAD'))
  })

  test('a missing line is one card, saying No rate', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])
    expect(await popover.getByRole('img', { name: copy.reports.cards.missing }).count()).toBe(1)
  })

  test('a missing currency is a card for each of its days', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
  })

  test('the cards come above the fields', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')

    await expect.poll(() => cardsIn(popover)).toHaveLength(1)
    const above = await popover.evaluate((dialog) => {
      const cards = dialog.querySelectorAll('[data-card]')
      const field = dialog.querySelector('[data-fix]')
      if (field === null || cards.length === 0) throw new Error('a card and a line are needed')
      const last = cards[cards.length - 1]
      return (last.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    })
    expect(above).toBe(true)
  })

  test('a borrowed card comes before a sure one', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' },
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' },
      ])
  })

  test('each card shows its currency, its day and its rate', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')

    await expect
      .poll(() => textsOf(popover.locator('[data-card]')))
      .toEqual([cardText('JPY', today(), '0.0091'), cardText('JPY', daysAgo(7), '0.0091')])
  })

  test('a typed rate marks its card, and the other day stays as it opened', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)

    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0095' },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
  })

  test('Use nearest marks the cards it fills, and leaves a missing one', async () => {
    const page = await aBorrowedWeek('0.0091', [today()])
    const popover = await openFigure(page, 'shown')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)
    const opened = await cardsIn(popover)

    await nearestButton(popover).click()

    await expect
      .poll(() => cardsIn(popover))
      .toEqual(
        opened.map((card) =>
          card.key === `${today()}-JPY` ? { ...card, mark: 'mine', rate: '0.0091' } : card,
        ),
      )
  })

  test('an undo takes a typed card back to missing, and a redo marks it', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await page.keyboard.press('Control+z')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])

    await page.keyboard.press('Control+Shift+z')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })

  test('a card typed over stays fixed until an undo', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '0.0091')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    const field = rateField(popover)
    await field.press('End')
    await field.pressSequentially('5')
    await expect.poll(() => savedUnder(popover).count()).toBe(0)

    await field.fill('')
    await page.keyboard.press('Tab')
    await expect.poll(() => focusedId(page)).not.toBe(`guess-${today()}-JPY`)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])

    await page.keyboard.press('Control+z')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'missing', rate: null }])

    await page.keyboard.press('Control+Shift+z')
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })
})

describe('a card’s page in a guessed figure’s popover', () => {
  test('the cards show no field, and the foot keeps its buttons', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')

    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)
    await expect.poll(() => popover.getByRole('textbox').count()).toBe(0)
    await expect.poll(() => nearestButton(popover).count()).toBe(1)
  })

  test('a missing card’s page says why it asks, and holds its field', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await expect
      .poll(() => popover.locator('[data-why]').innerText())
      .toBe(copy.reports.guesses.missing('JPY', 'CAD'))
    await expect.poll(() => rateField(popover, 'JPY').count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).count())
      .toBe(1)
  })

  test('a page says why its line asks, with no tile', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await expect.poll(() => popover.locator('[data-page] [data-why]').count()).toBe(1)
    expect(await popover.locator('[data-page] [data-rate]').count()).toBe(0)
  })

  test('a borrowed card’s page says the rate it borrowed and its day', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    const { noRate, using } = copy.reports.guesses.page
    await expect
      .poll(() => popover.locator('[data-page]').innerText())
      .toContain(noRate('JPY', 'CAD', shownDay(today())))
    await expect
      .poll(() => popover.locator('li:not([hidden]) p').first().innerText())
      .toContain(using(shownDay(daysAgo(7))))
    await expect.poll(() => dayField(popover, 'JPY', today()).count()).toBe(1)
  })

  test('Enter on a page saves and stays', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`guess-${daysAgo(7)}-JPY`)
  })

  test('← All rates brings the cards back, the one left where it was', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0095' },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('← All rates saves the rate typed on the page', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await rateField(popover).fill('0.0091')

    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
  })

  test('a page reopened holds its field’s text and its save', async () => {
    const page = await aYenWeekAndTheOneBefore()
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0095', 'JPY', daysAgo(7))
    await expect.poll(() => savedUnder(popover).count()).toBe(1)

    await allRates(popover)
    await openCard(popover, 'JPY', daysAgo(7))

    await expect.poll(() => rateField(popover).inputValue()).toBe('0.0095')
    await expect.poll(() => savedUnder(popover).count()).toBe(1)
  })

  test('a refusal stays under its field while its page is closed', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, 'abc')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allRates(popover)
    await openCard(popover)

    await expect.poll(() => rateField(popover).inputValue()).toBe('abc')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)
  })

  test('a sure card in the guessed popover opens its page, with no field or foot', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)

    await openSure(popover, 'JPY', daysAgo(7))

    await expect
      .poll(() => popover.locator('[data-kind]').innerText())
      .toBe(copy.reports.guesses.page.title.mine)
    expect(await popover.getByRole('textbox').count()).toBe(0)
    expect(await fetchThatAsks(popover).isVisible()).toBe(false)
  })

  test('a sure page offers no nearest rates, though a line borrows', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)

    await openSure(popover, 'JPY', daysAgo(7))

    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('← All rates from a sure page in the guessed popover shows its foot again', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'change')
    await expect.poll(async () => (await cardsIn(popover)).length).toBe(2)
    await openSure(popover, 'JPY', daysAgo(7))

    await allRates(popover)

    await expect.poll(() => nearestButton(popover).count()).toBe(1)
    await expect.poll(() => focusedId(page)).toBe(`card-${daysAgo(7)}-JPY`)
  })

  test('a missing card’s page offers Fetch, and no nearest rates', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await expect.poll(() => fetchThatAsks(popover).isVisible()).toBe(true)
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('a borrowed card’s page offers the nearest rates beside Fetch', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())

    await expect.poll(() => fetchThatAsks(popover).isVisible()).toBe(true)
    await expect.poll(() => nearestButton(popover).count()).toBe(1)
  })

  test('a page the button fixed offers nothing more', async () => {
    const page = await aBorrowedWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())

    await nearestButton(popover).click()

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.savedFrom(shownDay(daysAgo(7))))
    expect(await nearestButton(popover).count()).toBe(0)
    expect(await fetchThatAsks(popover).isVisible()).toBe(false)
  })

  test('← All rates sits at the page’s top left, above its card, its words on the box’s', async () => {
    const page = await aYenWeek()
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    const back = await boxOf(page, '[data-back]')
    const card = await boxOf(page, '[data-page]')
    const why = await boxOf(page, '[data-why]')

    expect(back.y).toBeLessThan(card.y)
    // A quiet button: its padding hangs left of the box, so its words start on the box's text.
    expect(back.x).toBeLessThan(card.x)
    expect(why.y).toBeGreaterThan(card.y)
  })

  test('leaving Reports by its shortcut closes the popover', async () => {
    const { page, press } = await launch(aHome())
    await yenFromCash(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await goTo(page, 'Reports')
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)

    press('ctrl+1')
    await expect.poll(() => page.isVisible(REPORT_TREE)).toBe(false)
    press('ctrl+3')
    await expect.poll(() => page.isVisible(REPORT_TREE)).toBe(true)

    await expect.poll(() => guesses(page).count()).toBe(0)
  })
})
