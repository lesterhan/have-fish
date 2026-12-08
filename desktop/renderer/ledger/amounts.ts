// How a spend's amount reads in a list: as paid, or in the home currency, and how sure it is.

import type { Mark } from '@have-fish/core/rate-for'
import { copy } from '../../copy'
import type { ListedTransaction, Money } from '../../shared/commands'

/** Whether an amount's rate was a guess: borrowed or missing. */
export const guessed = (mark: Mark | null): boolean => mark === 'borrowed' || mark === 'missing'

/** Whether an amount's rate was a sure one: cost, mine or estimate. */
export const sure = (mark: Mark | null): mark is 'cost' | 'mine' | 'estimate' =>
  mark === 'cost' || mark === 'mine' || mark === 'estimate'

export type Look = 'guessed' | 'converted' | 'plain'

/** How sure a figure looks: guessed if borrowed or missing, converted by a sure rate, or plain. */
export const lookOf = (mark: Mark | null): Look =>
  guessed(mark) ? 'guessed' : sure(mark) ? 'converted' : 'plain'

/** A spend in the home currency: its parts summed, and the weakest of their marks. */
export type HomeFigure = { money: Money; mark: Mark }

export type Reading = {
  /** Whether the list reads in the home currency; not, it reads what each spend was paid in. */
  inHome: boolean
  /** The home's code, for the heading: `In CAD`. */
  currency: string
  /** Each spend's figure in it, by the spend's id. */
  figures: ReadonlyMap<string, HomeFigure>
  /** C, the heading or the menu: the list flips. */
  onflip: () => void
}

/** The amount column's heading: `plain` where it can't flip, else the way it reads now. */
export const headingOf = (reading: Reading | undefined, plain: string): string =>
  reading === undefined
    ? plain
    : reading.inHome
      ? copy.reports.spends.inHome(reading.currency)
      : copy.reports.spends.asPaid

/** A row's amount: as paid, or the home's figure for it, and the mark the list draws. */
export function cellOf(
  t: Pick<ListedTransaction, 'id' | 'simple' | 'amounts'>,
  reading: Reading | undefined,
): { of: Money | Money[]; mark: Mark | null } {
  const paid = { of: t.simple ?? t.amounts, mark: null }
  if (reading === undefined || !reading.inHome) return paid
  const figure = reading.figures.get(t.id)
  if (figure === undefined) return paid
  // A spend with no rate keeps its figure, so no line loses it; the mark says it is a guess.
  if (figure.mark === 'missing') return { of: paid.of, mark: figure.mark }
  return { of: figure.money, mark: figure.mark }
}
