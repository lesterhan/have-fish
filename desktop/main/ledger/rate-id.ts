// A rate's id, derived from its source, day and pair: one rate per day, pair and source, so the
// day's rate typed again, either way round, is a new version of the same document.

import type { RateDoc } from '@have-fish/core/documents'
import { uuidV5 } from './uuid-v5'

// Changing it changes every rate's id.
const RATE_NAMESPACE = '1ba2c18c-1256-45ae-8e81-107659b23f02'

/** A UUID v5 (RFC 9562) of `<source>:<date>:<the two codes sorted>`. */
export function rateId(rate: Pick<RateDoc, 'date' | 'from' | 'to' | 'origin'>): string {
  const name = `${rate.origin.source}:${rate.date}:${[rate.from, rate.to].sort().join(':')}`
  return uuidV5(RATE_NAMESPACE, name)
}
