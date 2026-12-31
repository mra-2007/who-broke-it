import { LEG_NAMES, ROUTE, S, partyName, seen } from '../domain.js'

// The route as one strip of packing tape. Each piece is one holder, and a piece tears where the
// item got worse.
const HOLDERS = [...ROUTE.map(([giver]) => giver), 0]

export function Route({ order }) {
  const handovers = order.history.filter((e) => e.name === 'HandedOver').map((e) => e.args)
  const scans = new Map(handovers.map((a) => [Number(a.leg), a.scan]))
  let last = order.startCondition
  const torn = new Set()
  for (const [leg, scan] of scans) {
    if (Number(scan.condition) > last) torn.add(leg)
    last = Number(scan.condition)
  }
  const settled = order.status === S.Settled
  const byJury = order.history.filter((e) => e.name === 'LiabilityAssigned' && e.args.byJury).map((e) => Number(e.args.party))
  const lostOnTheWay = settled && order.nextLeg < 6 && order.condition === 3 && !byJury.length && last < 3
  if (lostOnTheWay) torn.add(order.nextLeg)
  const lastPiece = Math.max(3, order.nextLeg > 3 ? 6 : 3)

  return (
    <ol className="route" style={{ '--pieces': lastPiece + 1 }} aria-label="Who held the item">
      {HOLDERS.slice(0, lastPiece + 1).map((party, i) => {
        const here = !settled && i === order.nextLeg
        const reached = i <= order.nextLeg
        const scan = scans.get(i)
        const suspect = byJury.includes(party) && reached
        return (
          <li key={i} data-reached={reached} data-here={here} data-torn={torn.has(i) || suspect}>
            <span className="who">{partyName(party)}</span>
            <span className="tape" />
            <span className="scan">
              {scan ? <><b data-c={Number(scan.condition)}>{seen(scan)}</b> {LEG_NAMES[i]}</> : here ? 'Has it now' : settled && i === order.nextLeg ? (lostOnTheWay ? 'Lost here' : 'Ended here') : ''}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

