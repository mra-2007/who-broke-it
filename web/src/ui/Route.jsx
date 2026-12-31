import { Scribble, Tick } from './motion.jsx'
import { Stage } from './Stage.jsx'
import { LEG_NAMES, ROUTE, S, partyName, seen } from '../domain.js'

// The top of a case: the parcel at its current holder, and below it what each one signed. A gate turns
// red where the item got worse.
const HOLDERS = [...ROUTE.map(([giver]) => giver), 0]

function readRoute(order) {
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

  const pieces = HOLDERS.slice(0, lastPiece + 1)
  const bad = pieces.flatMap((party, i) => (torn.has(i) || (byJury.includes(party) && i <= order.nextLeg) ? [i] : []))
  return { pieces, scans, bad, settled, lostOnTheWay }
}

export function Route({ order, title, scan, children }) {
  const { pieces, scans, bad, settled, lostOnTheWay } = readRoute(order)
  const mode = order.condition === 3 ? 'gone' : bad.length || order.condition === 2 ? 'broken' : 'whole'
  return (
    <>
      <Stage title={title} names={pieces.map(partyName)} at={order.nextLeg} bad={bad} mode={mode} scan={scan}>{children}</Stage>
      <ol className="route" style={{ '--pieces': pieces.length }} aria-label="Who held the item">
        {pieces.map((party, i) => {
          const here = !settled && i === order.nextLeg
          const scan = scans.get(i)
          return (
            <li key={i} data-reached={i <= order.nextLeg} data-here={here} data-torn={bad.includes(i)}>
              <span className="who">{partyName(party)}</span>
              <span className="scan">
                {scan ? <><b data-c={Number(scan.condition)}>{seen(scan)}</b> {LEG_NAMES[i]}<span className="signed" title="Signed by the giver, the receiver and the chip"><Scribble i={party} /><Scribble i={pieces[i + 1] ?? 0} /><Tick /></span></> : here ? 'Has it now' : settled && i === order.nextLeg ? (lostOnTheWay ? 'Lost here' : 'Ended here') : ''}
              </span>
            </li>
          )
        })}
      </ol>
    </>
  )
}
