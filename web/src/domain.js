// Names and rules shared by the whole app. The numbers mirror contracts/src/CustodyEscrow.sol.
export const PARTY = { Seller: 0, Warehouse: 1, Courier: 2, Buyer: 3, None: 4, Unknown: 5 }
export const PARTIES = ['Seller', 'Warehouse', 'Courier', 'Buyer']
export const partyName = (p) => PARTIES[p] ?? 'Nobody'

export const CONDITION = { Perfect: 0, Worn: 1, Damaged: 2, Lost: 3 }
export const CONDITIONS = [
  { name: 'Perfect', hint: 'As the seller sent it', lossBps: 0 },
  { name: 'Worn', hint: 'Small marks, still sellable', lossBps: 2000 },
  { name: 'Damaged', hint: 'Broken or dented', lossBps: 6000 },
  { name: 'Lost', hint: 'Swapped, destroyed or missing', lossBps: 10000 },
]

export const STATUS = [
  'None', 'Listed', 'Outbound', 'Delivered', 'Returning', 'Returned', 'Disputed', 'Settled', 'Cancelled',
]
export const S = Object.fromEntries(STATUS.map((name, i) => [name, i]))

// [giver, receiver] of each handover
export const ROUTE = [[0, 1], [1, 2], [2, 3], [3, 2], [2, 1], [1, 0]]
export const LEG_NAMES = [
  'Warehouse intake', 'Courier pickup', 'Delivery', 'Return pickup', 'Warehouse return desk', 'Back to seller',
]
/** Who has the item once `nextLeg` handovers are done. */
export const holderAt = (nextLeg) => (nextLeg >= 6 ? 0 : ROUTE[nextLeg][0])

export const HANDOVER_TYPES = {
  Handover: [
    { name: 'orderId', type: 'uint256' },
    { name: 'leg', type: 'uint8' },
    { name: 'condition', type: 'uint8' },
    { name: 'sealIntact', type: 'bool' },
    { name: 'opened', type: 'bool' },
    { name: 'weightGrams', type: 'uint32' },
    { name: 'evidence', type: 'bytes32' },
  ],
}
export const REGISTER_TYPES = { Register: [{ name: 'owner', type: 'address' }] }
export const CLOSE_TYPES = {
  Close: [
    { name: 'orderId', type: 'uint256' },
    { name: 'nextLeg', type: 'uint8' },
    { name: 'round', type: 'uint8' },
    { name: 'condition', type: 'uint8' },
  ],
}
export const VERDICT_TYPES = {
  Verdict: [
    { name: 'orderId', type: 'uint256' },
    { name: 'round', type: 'uint8' },
    { name: 'liable', type: 'uint8' },
    { name: 'condition', type: 'uint8' },
    { name: 'completeHandover', type: 'bool' },
    { name: 'reason', type: 'bytes32' },
  ],
}

// Demo price. Rupees are only a label, so that people who do not think in ETH can follow.
export const PRICE_WEI = 1_000_000_000_000_000n // 0.001 ETH
export const PRICE_INR = 2000
export const JUROR_BOND_WEI = 500_000_000_000_000n
export const JURY_WINDOW = 24 * 3600
export const RETURN_WINDOW = 7 * 24 * 3600
export const LEG_TIMEOUT = 2 * 24 * 3600

export const rupees = (wei) => {
  const negative = wei < 0n
  const abs = negative ? -wei : wei
  const value = Number((abs * BigInt(PRICE_INR) + PRICE_WEI / 2n) / PRICE_WEI)
  return `${negative ? '−' : ''}₹${value.toLocaleString('en-IN')}`
}

/** Rounds amounts to whole rupees so that the rounded parts still add up to the rounded total. */
export function wholeRupees(amounts) {
  const one = PRICE_WEI / BigInt(PRICE_INR)
  const round = (wei) => ((wei + one / 2n) / one) * one
  let sum = 0n
  return amounts.map((wei) => {
    const before = round(sum)
    sum += wei
    return round(sum) - before
  })
}

export const NORMAL_WEIGHT = 820 // grams, the demo headphones in their box
export const WEIGHT_TOLERANCE_BPS = 300

/** A sealed box only shows its outside, and the words should not claim more. */
export const seen = ({ condition, opened }) => {
  const { name } = CONDITIONS[Number(condition)]
  return opened || Number(condition) === CONDITION.Lost ? name : `${name} outside`
}
