// Fetching the rates a figure guessed, in the built app, from a rate service each test starts:
// the ask, Allow this once and Always allow, and what a fetch fills in the popover.

import type { Locator, Page } from 'playwright-core'
import { describe, expect, test } from 'vitest'
import { copy } from '../copy'
import {
  type Answers,
  allowAlways,
  allowButton,
  allowOnce,
  aRateService,
  askIn,
  daysAgo,
  descriptionOf,
  fetchButton,
  fetchThatAsks,
  focusedAsks,
  focusedDescription,
  focusedId,
  focusedLabel,
  focusedText,
  goTo,
  nevermindButton,
  ratesSwitchIn,
  shownDay,
  toastIn,
  treeRow,
  twoFrames,
} from './app'
import {
  aBorrowedWeek,
  allRates,
  amountLine,
  aWeekOfTwoGuesses,
  aYenWeek,
  aYenWeekAndTheOneBefore,
  cardsIn,
  dayField,
  expectDotted,
  flip,
  footButtons,
  nearestButton,
  nextButton,
  openCard,
  openFigure,
  openSure,
  openUsed,
  rateField,
  savedUnder,
  textsOf,
  today,
  writeRate,
} from './rates'

// A packaged build always asks frankfurter.dev, whatever HAVE_FISH_RATES_URL says.
describe.skipIf(process.env.E2E_APP)('fetching the rates a figure guessed', () => {
  /** The Unsorted row's guessed figures in `cell`, each a button of its own. */
  const guessedIn = (page: Page, cell: string) =>
    treeRow(page, 'Unsorted').locator(`[data-cell=${cell}] [data-guessed]`)

  /** A week of yen and euros today: the yen borrows last week's rate, the euros have none. */
  const aYenAndEuroWeek = (env: Record<string, string>) => aBorrowedWeek('0.0091', [today()], env)

  /**
   * The service started with `by`, the shown figure opened and Allow this once (or `allow`)
   * clicked: the page, the popover it left for the tests to poll, and the service, so a test can
   * read `bases` and call `answer`.
   */
  async function missedAfterAllow(
    by: Answers,
    week: (env: Record<string, string>) => Promise<Page> = aYenWeek,
    allow: (popover: Locator) => Promise<void> = allowOnce,
  ) {
    const service = await aRateService('0.0091', 200, by)
    const page = await week(service.env)
    const popover = await openFigure(page, 'shown')
    await allow(popover)
    return { page, popover, service }
  }

  /** The switch set as `on` says, in Settings, then back to Reports: how a test sets it. */
  async function switchRates(page: Page, on: boolean) {
    const rates = await ratesSwitchIn(page)
    await rates.click()
    await expect.poll(() => rates.isChecked()).toBe(on)
    await goTo(page, 'Reports')
  }

  /**
   * The service started with `by`, the switch set through `ons` in turn, and the shown figure
   * opened: the page, the popover it opens for tests to poll, and the service, to read `asked`.
   */
  async function aSwitchedWeek(ons: boolean[], by: Answers = {}) {
    const service = await aRateService('0.0091', 200, by)
    const page = await aYenWeek(service.env)
    for (const on of ons) await switchRates(page, on)
    const popover = await openFigure(page, 'shown')
    return { page, popover, service }
  }

  /**
   * The service, the change figure of yen seven days back and euros today opened, 1.5 typed and
   * saved for the euros, then Allow this once: the page and the popover it left.
   */
  async function fetchedBesideTyped() {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '1.5', 'EUR')
    await expect.poll(() => savedUnder(popover, 'EUR').count()).toBe(1)
    await allRates(popover)
    await allowOnce(popover)
    return { page, popover }
  }

  /** The change figure of yen seven days back and today, opened, then Allow this once. */
  async function fetchedOverTwoDays(by: Answers = {}) {
    const service = await aRateService('0.0091', 200, by)
    const page = await aYenWeekAndTheOneBefore(service.env)
    const popover = await openFigure(page, 'change')
    await allowOnce(popover)
    return { page, popover }
  }

  test('a fetched card’s page says Fetched, and no more', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' }])
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const sure = await openUsed(page, 'shown')
    await openSure(sure)

    await expect
      .poll(() => sure.locator('[data-kind]').innerText())
      .toBe(copy.reports.guesses.page.title.estimate)
    expect(await sure.locator('[data-where]').count()).toBe(0)
  })

  test('a guessed figure offers Fetch rates', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
  })

  test('a figure that borrows a rate offers them too', async () => {
    const page = await aBorrowedWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
  })

  test('what fetching sends is asked only once Fetch is clicked', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')

    await expect.poll(() => allowButton(popover).count()).toBe(0)
  })

  test('Fetch says what is sent, and to whom', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()

    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
  })

  test('opened, it offers Allow this once, Always allow, then Nevermind', async () => {
    const page = await aYenWeek()

    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()

    await expect
      .poll(() => textsOf(askIn(popover).getByRole('button')))
      .toEqual([copy.reports.fetch.once, copy.reports.fetch.always, copy.reports.fetch.nevermind])
  })

  test('nothing is sent until I allow it, and then one request is', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()
    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
    expect(service.asked()).toBe(0)

    await allowButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
  })

  describe('the ask filling the popover', () => {
    test('the ask fills the popover in place of the cards and the foot', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')

      await fetchThatAsks(popover).click()

      await expect.poll(() => askIn(popover).isVisible()).toBe(true)
      expect(await popover.locator('[data-card]').count()).toBe(0)
      expect(await popover.locator('[data-foot]').count()).toBe(0)
    })

    test('the ask says where the rates come from before what a fetch sends', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()

      await expect
        .poll(async () => {
          const said = await askIn(popover).innerText()
          const from = said.indexOf(copy.reports.fetch.from)
          return from >= 0 && from < said.indexOf(copy.reports.fetch.sent)
        })
        .toBe(true)
    })

    test('the ask takes the cursor, so Escape reaches it', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')

      await fetchThatAsks(popover).click()

      await expect.poll(() => focusedLabel(page)).toBe(copy.reports.fetch.question)
    })

    test('the ask’s words are its description, read as it takes the cursor', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')

      await fetchThatAsks(popover).click()

      await expect.poll(() => focusedDescription(page)).toContain(copy.reports.fetch.from)
      await expect.poll(() => focusedDescription(page)).toContain(copy.reports.fetch.sent)
    })

    test('a Tab from the ask reaches Allow this once', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()
      await expect.poll(() => askIn(popover).isVisible()).toBe(true)

      await page.keyboard.press('Tab')

      await expect.poll(() => focusedText(page)).toBe(copy.reports.fetch.once)
    })

    test('with lookup off, the Fetch that asks first reads as a question', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      const asks = popover.getByRole('button', { name: copy.reports.fetch.question, exact: true })
      const fetches = popover.getByRole('button', { name: copy.reports.fetch.open, exact: true })

      await expect.poll(() => asks.count()).toBe(1)
      expect(await fetches.count()).toBe(0)
    })

    test('with lookup on, the Fetch that fetches at once reads as a statement', async () => {
      const { popover } = await aSwitchedWeek([true])
      const asks = popover.getByRole('button', { name: copy.reports.fetch.question, exact: true })
      const fetches = popover.getByRole('button', { name: copy.reports.fetch.open, exact: true })

      await expect.poll(() => fetches.count()).toBe(1)
      expect(await asks.count()).toBe(0)
    })

    test('Nevermind goes back to the cards, and fetches nothing', async () => {
      const service = await aRateService()
      const page = await aYenWeek(service.env)
      const popover = await openFigure(page, 'shown')
      const cards = await cardsIn(popover)
      await fetchThatAsks(popover).click()

      await nevermindButton(popover).click()

      await expect.poll(() => askIn(popover).count()).toBe(0)
      await expect.poll(() => cardsIn(popover)).toEqual(cards)
      expect(service.asked()).toBe(0)
    })

    test('and leaves the cursor on the Fetch it came from', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()

      await nevermindButton(popover).click()

      await expect.poll(() => focusedAsks(page)).toBe(true)
    })

    test('Escape on the ask goes one level back, and the popover stays', async () => {
      const page = await aYenWeek()
      const popover = await openFigure(page, 'shown')
      const cards = await cardsIn(popover)
      await fetchThatAsks(popover).click()

      await page.keyboard.press('Escape')

      await expect.poll(() => popover.count()).toBe(1)
      await expect.poll(() => askIn(popover).count()).toBe(0)
      await expect.poll(() => cardsIn(popover)).toEqual(cards)
      await expect.poll(() => focusedAsks(page)).toBe(true)
    })

    test('a click outside the ask closes the popover, fetching nothing', async () => {
      const service = await aRateService()
      const page = await aYenWeek(service.env)
      const popover = await openFigure(page, 'shown')
      await fetchThatAsks(popover).click()
      await expect.poll(() => askIn(popover).isVisible()).toBe(true)

      await page.getByRole('button', { name: copy.reports.week.before }).click()

      await expect.poll(() => popover.count()).toBe(0)
      expect(service.asked()).toBe(0)
    })

    test('Escape while an allowed fetch waits closes it, and the tree takes the cursor', async () => {
      const service = await aRateService('0.0091', 500)
      const page = await aYenWeek(service.env)
      const popover = await openFigure(page, 'shown')

      await allowOnce(popover)
      // The failed answer comes after 150 ms: this Escape lands while it is still on its way.
      await page.keyboard.press('Escape')

      await expect.poll(() => popover.count()).toBe(0)
      await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
    })

    test('a page’s ask fills the popover in place of the page', async () => {
      const page = await aYenWeekAndTheOneBefore()
      const popover = await openFigure(page, 'change')
      await openCard(popover, 'JPY', today())

      await fetchThatAsks(popover).click()

      await expect.poll(() => askIn(popover).isVisible()).toBe(true)
      expect(await popover.locator('[data-page]').count()).toBe(0)
      expect(await popover.getByRole('button', { name: copy.reports.cards.back }).count()).toBe(0)
      expect(await dayField(popover, 'JPY', today()).count()).toBe(0)
    })

    test('Nevermind on a page’s ask goes back to its field, the cursor on its Fetch', async () => {
      const page = await aYenWeekAndTheOneBefore()
      const popover = await openFigure(page, 'change')
      await openCard(popover, 'JPY', today())
      await writeRate(popover, 'abc', 'JPY', today())
      await expect
        .poll(() => popover.getByRole('alert').innerText())
        .toBe(copy.errors.codes.RATE_INVALID)

      await fetchThatAsks(popover).click()
      await nevermindButton(popover).click()

      await expect
        .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).isVisible())
        .toBe(true)
      await expect.poll(() => dayField(popover, 'JPY', today()).isVisible()).toBe(true)
      expect(await dayField(popover, 'JPY', today()).inputValue()).toBe('abc')
      await expect.poll(() => focusedAsks(page)).toBe(true)
    })

    test('Escape on a page’s ask goes back to the page', async () => {
      const page = await aYenWeekAndTheOneBefore()
      const popover = await openFigure(page, 'change')
      await openCard(popover, 'JPY', today())
      await fetchThatAsks(popover).click()

      await page.keyboard.press('Escape')

      await expect.poll(() => popover.count()).toBe(1)
      await expect
        .poll(() => popover.getByRole('button', { name: copy.reports.cards.back }).isVisible())
        .toBe(true)
      await expect.poll(() => dayField(popover, 'JPY', today()).isVisible()).toBe(true)
    })
  })

  test('Allow writes the day, and the figure stops guessing', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('the rate it fetched marks the figure an estimate', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    await expectDotted(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('and the total that holds it', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    const foot = page.locator("p:has-text('All spending')")
    await expectDotted(page, foot.locator('[data-look]').first())
  })

  test('and the list beside reads it dotted in the muted colour', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)

    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    await flip(page)

    await expectDotted(page, amountLine(page).locator('[data-look]'))
  })

  test('a borrowed figure is written too', async () => {
    const service = await aRateService()
    const page = await aBorrowedWeek('0.0091', [], service.env)

    await allowOnce(await openFigure(page, 'shown'))

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('Allow fills the field, and the popover stays open', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await expect.poll(() => popover.count()).toBe(1)
  })

  test('a fetch that fills the last line leaves no foot', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)

    await expect.poll(() => footButtons(popover).count()).toBe(0)
  })

  test('the first card takes the cursor once a fetch fills the last line', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await allowOnce(popover)

    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-JPY`)
  })

  test('a fetch fills a line with the rate it fetched', async () => {
    const { popover } = await fetchedBesideTyped()
    await openCard(popover, 'JPY', daysAgo(7))

    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')
  })

  test('a line a fetch filled says Fetched ✓ under it', async () => {
    const { popover } = await fetchedBesideTyped()
    await openCard(popover, 'JPY', daysAgo(7))

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a rate typed before a fetch keeps its value and Saved ✓', async () => {
    const { popover } = await fetchedBesideTyped()
    await openCard(popover, 'JPY', daysAgo(7))
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    expect(await dayField(popover, 'EUR', today()).inputValue()).toBe('1.5')
    expect(await savedUnder(popover, 'EUR').count()).toBe(1)
  })

  test('a line typed and a line fetched leave no foot', async () => {
    const { popover } = await fetchedBesideTyped()

    await expect.poll(() => footButtons(popover).count()).toBe(0)
  })

  test('a rate published the day before says the day it is of', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: daysAgo(1) } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetchedOf(shownDay(daysAgo(1))))
  })

  test('a missing currency fetched on two days is a line a day', async () => {
    const { popover } = await fetchedOverTwoDays()

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'estimate', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('each missing day says Fetched ✓ under its own field', async () => {
    const { popover } = await fetchedOverTwoDays()

    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a day the fetch missed is a line of its own, empty, saying why', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { start: daysAgo(3) } })
    await openCard(popover, 'JPY', daysAgo(7))

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(daysAgo(7))]))
    expect(await dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('')
  })

  test('the day that came beside a missed one fills', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { start: daysAgo(3) } })
    await openCard(popover, 'JPY', today())

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a fetch marks both days of a currency its estimate', async () => {
    const { popover } = await fetchedOverTwoDays()

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'estimate', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a fetch’s missed day borrows the day that came, an estimate', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { start: daysAgo(3) } })

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'borrowed', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a line the nearest button filled keeps its note through a fetch', async () => {
    const service = await aRateService()
    const page = await aYenAndEuroWeek(service.env)
    const popover = await openFigure(page, 'shown')

    await popover.getByRole('button', { name: copy.reports.guesses.nearest }).click()
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await allowOnce(popover)
    await openCard(popover, 'EUR', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'EUR', today())))
      .toBe(copy.reports.guesses.fetched)

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    expect(await descriptionOf(dayField(popover, 'JPY', today()))).toBe(
      copy.reports.guesses.savedFrom(shownDay(daysAgo(7))),
    )
  })

  test('a fetch fills over a rate refused, as it would an empty field', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await writeRate(popover, '1.7x')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allRates(popover)
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a field a fetch filled, left again, writes nothing', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    const field = dayField(popover, 'JPY', today())
    await expect.poll(() => field.inputValue()).toBe('0.0091')

    await field.focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)
    await page.keyboard.press('Control+z')

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(1)
  })

  test('typing over a filled field takes Fetched ✓ away', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    const field = dayField(popover, 'JPY', today())
    await expect.poll(() => descriptionOf(field)).toBe(copy.reports.guesses.fetched)

    await field.press('End')
    await field.pressSequentially('2')

    await expect.poll(() => descriptionOf(field)).toBe('')
  })

  test('typing over a filled field keeps what is typed', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover, 'JPY', today())
    const field = dayField(popover, 'JPY', today())
    await expect.poll(() => descriptionOf(field)).toBe(copy.reports.guesses.fetched)

    await field.press('End')
    await field.pressSequentially('2')

    await expect.poll(() => field.inputValue()).toBe('0.00912')
  })

  test('an undo on a fetch over two days empties both days', async () => {
    const { page, popover } = await fetchedOverTwoDays()
    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)

    await page.keyboard.press('Control+z')

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('')
    await expect.poll(() => descriptionOf(dayField(popover, 'JPY', today()))).toBe('')
    await allRates(popover)
    await openCard(popover, 'JPY', daysAgo(7))
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('')
    await expect.poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7)))).toBe('')

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'missing', rate: null },
      ])
    // Only today's rate clears the shown figure: last week's stays guessed either way.
    await expect
      .poll(() => treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count())
      .toBe(1)
    await twoFrames(page)
    expect(
      await treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-guessed]').count(),
    ).toBe(1)
  })

  test('Control+Shift+Z after that gives back both days, each with its Fetched ✓', async () => {
    const { page, popover } = await fetchedOverTwoDays()
    await openCard(popover, 'JPY', today())
    await page.keyboard.press('Control+z')
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('')
    await allRates(popover)
    await openCard(popover, 'JPY', daysAgo(7))
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('')

    await allRates(popover)
    await page.keyboard.press('Control+Shift+z')

    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', daysAgo(7))))
      .toBe(copy.reports.guesses.fetched)
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a new popover asks again: once is once', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    const lastWeek = await openFigure(page, 'before')
    await expect.poll(() => allowButton(lastWeek).count()).toBe(0)
    await fetchThatAsks(lastWeek).click()

    await expect.poll(() => lastWeek.getByText(copy.reports.fetch.from).count()).toBe(1)
  })

  test('a rate typed before a fetch is saved first, and the fetch skips it', async () => {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY')
    await rateField(popover, 'JPY').fill('0.0100')

    await allRates(popover)
    await allowOnce(popover)

    await expect.poll(() => service.bases()).toEqual(['EUR'])
  })

  test('a fetch skips the lines saved in the popover', async () => {
    const service = await aRateService('0.0091')
    const { page } = await aWeekOfTwoGuesses(service.env)
    const popover = await openFigure(page, 'change')
    await writeRate(popover, '0.0091', 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)

    await allRates(popover)
    await allowOnce(popover)

    await expect.poll(() => service.bases()).toEqual(['EUR'])
  })

  test('a save the cursor left behind does not pull it back', async () => {
    const { page } = await aWeekOfTwoGuesses()
    const popover = await openFigure(page, 'change')
    await page.waitForFunction(() => document.getAnimations().length === 0)
    await openCard(popover, 'JPY')
    const jpy = rateField(popover, 'JPY')
    await jpy.fill('0.0091')

    await allRates(popover)
    // On the Fetch, not clicking it: the ask hides what a stray cursor could land on.
    await fetchThatAsks(popover).focus()

    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${daysAgo(7)}-JPY`, mark: 'mine', rate: '0.0091' })
    await expect.poll(() => focusedAsks(page)).toBe(true)
    await openCard(popover, 'JPY')
    await expect.poll(() => savedUnder(popover, 'JPY').count()).toBe(1)
  })

  test('a saved line shows Saved ✓ alone, with no offer to use', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    const older = copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')
    await openCard(popover)
    await expect.poll(() => popover.getByText(older).count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await rateField(popover).fill('0.0091')
    await rateField(popover).press('Enter')

    await expect.poll(() => savedUnder(popover).count()).toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(0)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
    await expect.poll(() => popover.getByText(older).count()).toBe(0)
  })

  test('Ctrl+Z takes the fetched rates back', async () => {
    const service = await aRateService()
    const page = await aYenWeek(service.env)
    await allowOnce(await openFigure(page, 'shown'))
    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)

    await page.keyboard.press('Control+z')

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(1)
  })

  test('a service that fails leaves the popover open', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await expect.poll(() => popover.count()).toBe(1)
  })

  test('a fetch that missed one currency fills the other beside its line', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await allRates(popover)
    await openCard(popover, 'EUR', today())
    expect(await dayField(popover, 'EUR', today()).inputValue()).toBe('')
  })

  test('and its reason is the service it couldn’t reach', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' })

    expect(await popover.getByRole('alert').count()).toBe(0)
    await openCard(popover, 'EUR', today())

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('the cursor is on the card left asking', async () => {
    const { page, popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' })

    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)
  })

  test('the currency that came is written, and its line goes for good', async () => {
    const { page, popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await expect
      .poll(async () => {
        const again = await openFigure(page, 'shown')
        const cards = await cardsIn(again)
        await page.keyboard.press('Escape')
        return cards
      })
      .toEqual([
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a fetch that reached nothing leaves every line with its reason', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await expect.poll(() => focusedId(page)).toMatch(/^card-/)

    expect(await popover.getByRole('alert').count()).toBe(0)
    await openCard(popover, 'JPY', today())
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('a try again asks only for what missed', async () => {
    const { popover, service } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    const already = service.bases().length

    await allRates(popover)
    service.answer({})
    await allowOnce(popover)

    await expect.poll(() => service.bases().slice(already)).toEqual(['EUR'])
  })

  test('an undo forgets what the fetch missed, so a try again asks the undone day too', async () => {
    const { page, popover, service } = await missedAfterAllow(
      { EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await openCard(popover, 'JPY', today())
    const jpy = dayField(popover, 'JPY', today())
    await expect.poll(() => jpy.inputValue()).toBe('0.0091')
    const already = service.bases().length

    await jpy.click()
    await page.keyboard.press('Control+z')
    await expect.poll(() => jpy.inputValue()).toBe('')

    await allRates(popover)
    service.answer({})
    await allowOnce(popover)

    await expect.poll(() => service.bases().slice(already).sort()).toEqual(['EUR', 'JPY'])
  })

  test('a try again that fills the last line leaves no foot', async () => {
    const { popover, service } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    service.answer({})
    await allowOnce(popover)

    await expect.poll(() => footButtons(popover).count()).toBe(0)
  })

  test('a day with nothing published in its week offers the last rate before it', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await allowOnce(popover)
    await openCard(popover)

    // An offer, not a refusal: said in the field's note, with no alert.
    await expect
      .poll(() =>
        popover.getByText(copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')).count(),
      )
      .toBe(1)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
  })

  test('and a Use it button under it', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('Use it fills the field with the older rate', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
  })

  test('a line Use it filled says the day its rate is from', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.savedFrom('Mon 28 Feb 2022'))
  })

  test('a line Use it filled offers it no more', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    expect(await popover.getByRole('button', { name: copy.reports.fetch.use }).count()).toBe(0)
  })

  test('the figure Use it wrote is dotted', async () => {
    const { page, popover } = await missedAfterAllow({ JPY: { end: '2022-02-28' } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    await expectDotted(page, treeRow(page, 'Unsorted').locator('[data-cell=shown] [data-look]'))
  })

  test('Use it on one day fills that day only', async () => {
    const { popover } = await fetchedOverTwoDays({ JPY: { end: '2022-02-28' } })
    await openCard(popover, 'JPY', daysAgo(7))
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)

    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()
    await expect.poll(() => dayField(popover, 'JPY', daysAgo(7)).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'JPY', today())
    expect(await dayField(popover, 'JPY', today()).inputValue()).toBe('')
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('Use it on a page fills its day, and the cursor goes to Next →', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { end: '2022-02-28' }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await openCard(popover, 'JPY', today())
    await popover.getByRole('button', { name: copy.reports.fetch.use }).click()

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')
    await expect.poll(() => focusedText(page)).toBe(copy.reports.cards.next)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${today()}-EUR`, mark: 'missing', rate: null },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a currency with no rate on or before the day has none to offer', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: null } })
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(today())]))
  })

  test('and no Use it button', async () => {
    const { popover } = await missedAfterAllow({ JPY: { end: null } })
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.reports.fetch.none('JPY', [shownDay(today())]))

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(0)
  })

  test('a fetch that missed everything leaves the cursor on its first card, and Escape closes', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await expect.poll(() => focusedId(page)).toBe(`card-${today()}-EUR`)

    await page.keyboard.press('Escape')

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a currency that came leaves no nearest rates to use', async () => {
    const { popover } = await missedAfterAllow({ EUR: { status: 500 } }, aYenAndEuroWeek)
    await openCard(popover, 'JPY', today())
    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.guesses.nearest }).count())
      .toBe(0)
  })

  test('a refused rate’s words give way to a fetch that missed', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover)
    const field = rateField(popover)
    await field.fill('1.7x')
    await field.press('Enter')
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATE_INVALID)

    await allRates(popover)
    await allowOnce(popover)
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('a click on another control while a fetch waits closes it', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()
    await allowButton(popover).click()

    // The failed ask answers after 150 ms: this click lands while it is still on its way.
    await page.getByRole('button', { name: copy.reports.week.before }).click()

    await expect.poll(() => popover.count()).toBe(0)
  })

  test('a click on nothing while a fetch waits gives the tree the cursor', async () => {
    const service = await aRateService('0.0091', 500)
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await fetchThatAsks(popover).click()
    await allowButton(popover).click()

    // The total is no control: the click gives the tree the cursor, as main's click away does.
    await page.getByText(copy.reports.tree.total, { exact: true }).click()

    await expect.poll(() => popover.count()).toBe(0)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
    await expect.poll(() => focusedLabel(page)).toBe(copy.reports.tree.label)
  })

  test('with the switch on, the figure offers the Fetch rates button', async () => {
    const { popover } = await aSwitchedWeek([true])

    await expect.poll(() => fetchButton(popover).count()).toBe(1)
  })

  test('and no ask first', async () => {
    const { popover } = await aSwitchedWeek([true])

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(0)
  })

  test('with the switch on, the button fills the field', async () => {
    const { popover } = await aSwitchedWeek([true])

    await fetchButton(popover).click()
    await openCard(popover)

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('the button fetches, and the figure stops guessing', async () => {
    const { page, popover } = await aSwitchedWeek([true])

    await fetchButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('the button asks the service once', async () => {
    const { page, popover, service } = await aSwitchedWeek([true])

    await fetchButton(popover).click()

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
  })

  test('a fetch that missed says why on the line', async () => {
    const { popover } = await aSwitchedWeek([true], { JPY: { status: 500 } })

    await fetchButton(popover).click()
    await openCard(popover)

    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('the switch off again, the figure asks first', async () => {
    const { popover } = await aSwitchedWeek([true, false])

    await expect.poll(() => fetchThatAsks(popover).count()).toBe(1)
  })

  test('and opening the ask sends nothing', async () => {
    const { popover, service } = await aSwitchedWeek([true, false])

    await fetchThatAsks(popover).click()

    await expect.poll(() => popover.getByText(copy.reports.fetch.from).count()).toBe(1)
    expect(service.asked()).toBe(0)
  })

  test('Always allow writes the rates, and the figure stops guessing', async () => {
    const { page } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
  })

  test('Always allow says lookup is now always allowed', async () => {
    const { page } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => toastIn(page).innerText()).toContain(copy.reports.fetch.allowed)
  })

  test('a second toast replaces the words of an earlier one', async () => {
    const { page, popover } = await missedAfterAllow({}, aYenWeek, allowAlways)
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.reports.fetch.allowed)

    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)
    await goTo(page, 'Ledger')
    await page.getByRole('listbox', { name: copy.app.places.ledger }).focus()
    await expect.poll(() => toastIn(page).innerText()).toContain(copy.reports.fetch.allowed)
    await page.keyboard.press('g')

    await expect.poll(() => toastIn(page).innerText()).toContain(copy.app.toast.nothingToFix)
    expect(await toastIn(page).innerText()).not.toContain(copy.reports.fetch.allowed)
  })

  test('Allow this once shows no message', async () => {
    const { page } = await missedAfterAllow({}, aYenWeek, allowOnce)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(await toastIn(page).innerText()).toBe('')
  })

  test('and asks the service once', async () => {
    const { page, service } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    expect(service.asked()).toBe(1)
  })

  test('and turns Look up rates online on', async () => {
    const { page } = await missedAfterAllow({}, aYenWeek, allowAlways)

    await expect.poll(() => guessedIn(page, 'shown').count()).toBe(0)
    const rates = await ratesSwitchIn(page)

    await expect.poll(() => rates.isChecked()).toBe(true)
  })

  test('Always allow fills the field too', async () => {
    const { popover } = await missedAfterAllow({}, aYenWeek, allowAlways)
    await openCard(popover)

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.fetched)
  })

  test('a fetch that failed leaves Look up rates online on', async () => {
    const { page, popover } = await missedAfterAllow(
      { JPY: { status: 500 } },
      aYenWeek,
      allowAlways,
    )
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    const rates = await ratesSwitchIn(page)

    await expect.poll(() => rates.isChecked()).toBe(true)
  })

  test('and the button stands in place of the ask in that popover', async () => {
    const { popover } = await missedAfterAllow({ JPY: { status: 500 } }, aYenWeek, allowAlways)
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)

    await allRates(popover)
    await expect.poll(() => fetchButton(popover).count()).toBe(1)
    await expect.poll(() => fetchThatAsks(popover).count()).toBe(0)
  })

  test('and the next figure fetches without asking', async () => {
    const { page, popover, service } = await missedAfterAllow(
      { JPY: { status: 500 } },
      aYenWeek,
      allowAlways,
    )
    await openCard(popover)
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect.poll(() => popover.count()).toBe(0)

    const again = await openFigure(page, 'shown')

    await expect.poll(() => fetchButton(again).count()).toBe(1)
    await expect.poll(() => fetchThatAsks(again).count()).toBe(0)
    await fetchButton(again).click()
    await expect.poll(() => service.asked()).toBe(2)
  })

  test('a missing card’s page offers no nearest rates though another line borrows', async () => {
    const page = await aYenAndEuroWeek({})
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'EUR', today())

    await expect.poll(() => fetchThatAsks(popover).isVisible()).toBe(true)
    expect(await nearestButton(popover).count()).toBe(0)
  })

  test('a page’s Fetch asks its own day, and the other day borrows it', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    await allowOnce(popover)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toEqual([
        { key: `${daysAgo(7)}-JPY`, mark: 'borrowed', rate: '0.0091' },
        { key: `${today()}-JPY`, mark: 'estimate', rate: '0.0091' },
      ])
  })

  test('a page’s Fetch asks one currency, and leaves the borrowed line as it was', async () => {
    const service = await aRateService()
    const page = await aYenAndEuroWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'EUR', today())

    await allowOnce(popover)
    await allRates(popover)

    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-EUR`, mark: 'estimate', rate: '0.0091' })
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-JPY`, mark: 'borrowed', rate: '0.0091' })
    expect(service.bases()).toEqual(['EUR'])
  })

  test('a page’s Fetch that missed says why, with Use it', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await allowOnce(popover)

    await expect
      .poll(() =>
        popover.getByText(copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')).count(),
      )
      .toBe(1)
    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
  })

  test('a page’s Fetch that misses its day keeps the cursor in its field', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover)

    await allowOnce(popover)

    await expect
      .poll(() => popover.getByRole('button', { name: copy.reports.fetch.use }).count())
      .toBe(1)
    await expect.poll(() => nextButton(popover).count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)
  })

  test('after a page’s miss, the overview’s Fetch asks both days not saved', async () => {
    const service = await aRateService('0.0091', 200, { JPY: { end: '2022-02-28' } })
    const page = await aYenAndEuroWeek(service.env)
    const popover = await openFigure(page, 'shown')
    await openCard(popover, 'JPY', today())
    const older = copy.reports.fetch.older('JPY', 'Mon 28 Feb 2022', '0.0091')

    await allowOnce(popover)
    await expect.poll(() => popover.getByText(older).count()).toBe(1)

    const after = service.bases().length
    await allRates(popover)
    await allowOnce(popover)

    await expect.poll(() => service.bases().slice(after).sort()).toEqual(['EUR', 'JPY'])
    await expect
      .poll(() => cardsIn(popover))
      .toContainEqual({ key: `${today()}-EUR`, mark: 'estimate', rate: '0.0091' })
  })

  test('a page’s fetch keeps the other lines missed', async () => {
    const { popover, service } = await missedAfterAllow(
      { JPY: { status: 500 }, EUR: { status: 500 } },
      aYenAndEuroWeek,
    )
    await openCard(popover, 'JPY', today())

    service.answer({ EUR: { status: 500 } })
    await allowOnce(popover)

    await expect.poll(() => dayField(popover, 'JPY', today()).inputValue()).toBe('0.0091')

    await allRates(popover)
    await openCard(popover, 'EUR', today())
    await expect
      .poll(() => popover.getByRole('alert').innerText())
      .toBe(copy.errors.codes.RATES_NOT_FETCHED)
  })

  test('after a page’s call the cursor is on Next →', async () => {
    const service = await aRateService()
    const page = await aYenWeekAndTheOneBefore(service.env)
    const popover = await openFigure(page, 'change')
    await openCard(popover, 'JPY', today())

    await allowOnce(popover)

    await expect.poll(() => focusedText(page)).toBe(copy.reports.cards.next)
  })

  test('a page’s Fetch with no day left sends nothing', async () => {
    const { page, popover, service } = await aSwitchedWeek([true])
    await openCard(popover)
    await dayField(popover, 'JPY', today()).fill('0.0091')

    await fetchButton(popover).click()

    await expect
      .poll(() => descriptionOf(dayField(popover, 'JPY', today())))
      .toBe(copy.reports.guesses.saved)
    await expect.poll(() => popover.getByRole('alert').count()).toBe(0)
    await expect.poll(() => focusedId(page)).toBe(`guess-${today()}-JPY`)

    await allRates(popover)
    await expect
      .poll(() => cardsIn(popover))
      .toEqual([{ key: `${today()}-JPY`, mark: 'mine', rate: '0.0091' }])
    expect(service.asked()).toBe(0)
  })
})
