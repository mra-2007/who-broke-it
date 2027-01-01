// Sample data for the company dashboard, and the sums shown on it. Every number on the page is
// added up from these made-up parcels. Losses with no clue are split by the contract's own formula.
import { CONDITIONS } from './domain.js'

export const WEEKS = 12
export const COURIERS = ['Courier A', 'Courier B', 'Courier C', 'Courier D']
export const WAREHOUSES = ['Warehouse 1', 'Warehouse 2', 'Warehouse 3']
export const SELLERS = ['Seller P', 'Seller Q', 'Seller R', 'Seller S', 'Seller T', 'Seller U']
export const ROUTES = ['Hyderabad to Pune', 'Hyderabad to Chennai', 'Mumbai to Delhi', 'Mumbai to Jaipur', 'Delhi to Lucknow', 'Delhi to Kolkata']
export const VIEWS = { courier: ['Couriers', COURIERS], warehouse: ['Warehouses', WAREHOUSES], route: ['Routes', ROUTES] }

// How often a parcel breaks in each firm's hands, and on each route when nobody sees it.
const BREAKS = { 'Courier A': 0.008, 'Courier B': 0.031, 'Courier C': 0.012, 'Courier D': 0.006, 'Warehouse 1': 0.007, 'Warehouse 2': 0.022, 'Warehouse 3': 0.009 }
const HIDDEN = [0.016, 0.02, 0.028, 0.085, 0.02, 0.034]
const OPEN_STATES = ['Waiting for a jury', 'Jury is voting', 'Waiting for the next signature']

/** TrackRecord.riskOf, as plain numbers: 2 losses in 100 to start with, and never better than 1 in 200. */
export const riskOf = ({ blame, handled }) => Math.max(1 / 200, (2 + blame) / (100 + handled))

/** A small random source with a fixed start, so that everybody sees the same sample. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeSample(count = 1200) {
  const roll = dice(2027)
  const pick = (list) => list[Math.floor(roll() * list.length)]
  const records = Object.fromEntries([...COURIERS, ...WAREHOUSES, ...SELLERS].map((n) => [n, { handled: 0, blame: 0 }]))
  const parcels = Array.from({ length: count }, (_, i) => {
    const route = pick(ROUTES)
    // Each warehouse sends out the parcels of its own city.
    const warehouse = WAREHOUSES[Math.floor(ROUTES.indexOf(route) / 2)]
    const p = { id: 4001 + i, week: Math.floor((i * WEEKS) / count), route, warehouse, courier: pick(COURIERS), seller: pick(SELLERS), price: 100 * Math.round(8 + 170 * roll() ** 2), opened: roll() < 0.45 }
    const chance = roll(), c = BREAKS[p.courier], w = BREAKS[p.warehouse], hidden = HIDDEN[ROUTES.indexOf(route)]
    // An opened box shows who had it, so it leaves no loss without a clue.
    const cause = chance < c ? 'courier' : chance < c + w ? 'warehouse' : chance < c + w + 0.004 ? 'seller' : !p.opened && chance < c + w + 0.004 + hidden ? 'unknown' : null
    const firms = [p.seller, p.warehouse, p.courier]
    if (cause) {
      const { name, lossBps } = CONDITIONS[pick([1, 2, 2, 2, 3])]
      const part = lossBps / 10000
      Object.assign(p, { cause, condition: name, loss: p.price * part, open: i >= count - 260 })
      const risks = firms.map((f) => riskOf(records[f])), sum = risks.reduce((a, b) => a + b)
      p.pays = cause === 'unknown' ? Object.fromEntries(firms.map((f, k) => [f, (p.loss * risks[k]) / sum])) : { [p[cause]]: p.loss }
      if (p.open) p.state = pick(OPEN_STATES)
      // As in the contract, a record changes only when the order is closed.
      else for (const f in p.pays) records[f].blame += p.pays[f] / p.price
    } else p.moving = i >= count - 70
    if (!p.open && !p.moving) for (const f of firms) ++records[f].handled
    return p
  })
  return { parcels, records }
}

/** What one parcel can be expected to lose: its price times the risk of each firm that holds it. */
export function expectedLoss(records, price, firms) {
  const parts = firms.map((name) => ({ name, risk: riskOf(records[name]), cost: price * riskOf(records[name]) }))
  return { parts, total: parts.reduce((a, p) => a + p.cost, 0) }
}

const total = (list, of) => list.reduce((a, x) => a + of(x), 0)

/** The sums for one view: one row per courier, warehouse or route. Open claims are counted apart. */
export function summarise({ parcels, records }, view, chosen = null) {
  const mine = chosen ? parcels.filter((p) => p[view] === chosen) : parcels
  const closed = mine.filter((p) => p.loss && !p.open)
  const open = mine.filter((p) => p.open)
  const moving = mine.filter((p) => p.moving)
  // For a firm this is what it paid. For a route it is every loss on the way.
  const cost = (p, name) => (view === 'route' ? p.loss : p.pays[name] ?? 0)
  const rows = VIEWS[view][1].map((name) => {
    const own = parcels.filter((p) => p[view] === name)
    const lost = own.filter((p) => p.loss && !p.open)
    const proven = total(lost.filter((p) => p.cause !== 'unknown'), (p) => cost(p, name))
    const noClue = total(lost.filter((p) => p.cause === 'unknown'), (p) => cost(p, name))
    return { name, parcels: own.length, losses: lost.length, proven, noClue, total: proven + noClue, per100: (proven + noClue) / own.length * 100, risk: records[name] ? riskOf(records[name]) : null }
  }).sort((a, b) => b.total - a.total)
  const noClue = closed.filter((p) => p.cause === 'unknown')
  return {
    rows, open,
    parcels: mine.length,
    lost: total(closed, (p) => p.loss),
    losses: closed.length,
    noClue: total(noClue, (p) => p.loss),
    noClueCount: noClue.length,
    moving: moving.length,
    atRisk: total([...open, ...moving], (p) => p.price),
    weeks: Array.from({ length: WEEKS }, (_, w) => total(closed.filter((p) => p.week === w), (p) => p.loss)),
  }
}

/** The open claims as a spreadsheet. */
export const toCsv = (claims) => [
  ['Parcel', 'Route', 'Warehouse', 'Courier', 'Condition', 'Value in rupees', 'Claim in rupees', 'State', 'Note'],
  ...claims.map((p) => [p.id, p.route, p.warehouse, p.courier, p.condition, p.price, Math.round(p.loss), p.state, 'Sample data']),
].map((r) => r.join(',')).join('\n')
