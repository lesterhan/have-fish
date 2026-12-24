// Generators of valid bank format documents, for property tests only.

import { CURRENCIES } from '@have-fish/core/currencies'
import type { AmountLayout, BankFormatDoc } from '@have-fish/core/documents'
import type { Versioned } from '@have-fish/core/versioned'
import fc from 'fast-check'
import { accountOrigin, deletedAt, version, wordText } from './arbitrary'

const headerNames = fc.uniqueArray(wordText, {
  minLength: 3,
  maxLength: 10,
})

const bankFormatHeader = fc
  .tuple(headerNames, fc.boolean())
  .map(([names, blank]) => (blank ? [...names, ''] : names))

// From the header's named columns: date, amount, description, and maybe the other picks; words
// distinct within a layout, and byCurrency codes and accounts distinct.
const bankFormatDoc: fc.Arbitrary<BankFormatDoc> = bankFormatHeader.chain((header) => {
  const named = header.filter((name) => name !== '')
  return fc
    .record({
      picks: fc.shuffledSubarray(named, { minLength: named.length, maxLength: named.length }),
      id: fc.uuid({ version: 4 }),
      accountId: fc.uuid({ version: 4 }),
      kind: fc.constantFrom('signed', 'liability', 'direction'),
      currency: fc.boolean(),
      status: fc.boolean(),
      paid: fc.boolean(),
      fee: fc.boolean(),
      feeCurrency: fc.boolean(),
      on: fc.constantFrom('top', 'part'),
      inWord: fc.boolean(),
      moveWord: fc.boolean(),
      leftOut: fc.constantFrom(0, 1, 2),
      through: fc.constantFrom(0, 1, 2),
      statusLeftOut: fc.constantFrom(0, 1, 2),
      words: fc.uniqueArray(wordText, {
        minLength: 9,
        maxLength: 9,
        selector: (s) => s.toLowerCase(),
      }),
      deletedAt: fc.option(deletedAt, { nil: null }),
      origin: accountOrigin,
    })
    .chain((base) => {
      const codes = fc.uniqueArray(fc.constantFrom(...CURRENCIES), { maxLength: 3 })
      const ids = fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 3, maxLength: 3 })
      return fc.tuple(codes, ids).map(([currencies, accounts]) => {
        let at = 0
        let w = 0
        const next = () => base.picks[at++] ?? ''
        const left = () => base.picks.length - at
        const word = () => base.words[w++] ?? ''
        const dateColumn = next()
        const amountColumn = next()
        const description = next()
        const kind: AmountLayout['kind'] =
          base.kind === 'direction' && left() > 0
            ? 'direction'
            : base.kind === 'liability'
              ? 'liability'
              : 'signed'
        const directionColumn = kind === 'direction' ? next() : null
        const currencyColumn = base.currency && left() > 0 ? next() : null
        const statusColumn = base.status && left() > 0 ? next() : null
        const paid = base.paid && left() >= 2 ? { amount: next(), currency: next() } : null
        let fee: { amount: string; currency: string | null; on: 'top' | 'part' } | null = null
        if (base.fee && left() > 0) {
          const amount = next()
          const currency = base.feeCurrency && left() > 0 ? next() : null
          fee = { amount, currency, on: base.on }
        }
        const amount =
          kind === 'direction'
            ? {
                kind,
                column: amountColumn,
                direction: directionColumn ?? '',
                outWord: word(),
                inWord: base.inWord ? word() : null,
                moveWord: base.moveWord ? word() : null,
                leftOut: Array.from({ length: base.leftOut }, () => word()),
              }
            : { kind, column: amountColumn }
        const status =
          statusColumn === null
            ? null
            : {
                column: statusColumn,
                through: Array.from({ length: base.through }, () => word()),
                leftOut: Array.from({ length: base.statusLeftOut }, () => word()),
              }
        const byCurrency = currencies
          .map((currency, i) => ({ currency, accountId: accounts[i] ?? '' }))
          .filter((entry) => entry.accountId !== base.accountId)
        // Keys in the schema's order, so a document compares equal as JSON text too.
        return {
          type: 'bankFormat',
          id: base.id,
          accountId: base.accountId,
          header,
          date: { kind: 'iso', column: dateColumn },
          amount,
          description,
          currency: currencyColumn,
          status,
          paid,
          fee,
          byCurrency,
          deletedAt: base.deletedAt,
          origin: base.origin,
        }
      })
    })
})

export const bankFormat: fc.Arbitrary<Versioned<BankFormatDoc>> = fc.record({
  doc: bankFormatDoc,
  version,
})
