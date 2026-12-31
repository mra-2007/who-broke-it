// What a firm would pay if the inside turns out to be broken and no clue shows who did it.
// The same rule as `riskOf` and `unknownShares` in the contract.
import { PARTY } from './domain.js'

const TOLERANCE = 0.03 // same as WEIGHT_TOLERANCE_BPS

const riskOf = ({ handled, blame }) => Math.max((2 + blame) / (100 + handled), 1 / 200)

/** Share of the loss, 0 to 1, for `me` once `scan` is signed and I have the item. */
export function shareAfter(order, scan, me) {
  if (scan.opened) return 0 // everyone saw it whole, so nothing hidden is left from before
  if (order.clue < PARTY.None) return order.clue === me ? 1 : 0
  // A clue in this very scan points to the giver, so the receiver owes nothing for what came before.
  const before = order.weightGrams
  if (!scan.sealIntact || (before && Math.abs(scan.weightGrams - before) > before * TOLERANCE)) return 0
  const suspects = new Set([...order.suspects.filter((p) => p !== PARTY.Buyer), me])
  const risks = [...suspects].map((p) => [p, riskOf(order.records[p])])
  const sum = risks.reduce((n, [, r]) => n + r, 0)
  return riskOf(order.records[me]) / sum
}
