import { useEffect, useState } from 'react'
import { id as hashText } from 'ethers'
import { JUROR_NAMES } from '../chain/client.js'
import { ONE_IN, waitForPick } from '../surprise.js'
import { Reel } from './motion.jsx'
import { Claim } from './Claim.jsx'
import { Conditions, Evidence, Risk, ScanForm, Signatures, useEvidence } from './parts.jsx'
import {
  LEG_NAMES, NORMAL_WEIGHT, PARTIES, PARTY, ROUTE, S, holderAt, partyName, rupees,
} from '../domain.js'

const PROBLEMS = ['Damaged', 'Swapped for something else', 'Fake', 'Another seller\'s stock']
const TAB_NAMES = { handover: 'Hand over', dispute: 'Report a problem', settle: 'Close the order', skip: 'Skip time', draws: 'Keep the parcel moving' }

/** Three seats. Names run past while the draw is on its way, then stop on the jurors. */
function Seats({ pool, drawn, spinning = false }) {
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!spinning) return
    const timer = setInterval(() => setTurn((n) => n + 1), 75)
    return () => clearInterval(timer)
  }, [spinning])
  return (
    <ul className="seats" data-spinning={spinning}>
      {[0, 1, 2].map((i) => (drawn[i] ? <Reel key={`d${i}`} name={drawn[i]} pool={pool} i={i} /> : <li key={i} data-drawn="false"><span key={turn}>{spinning ? pool[(turn + i * 2) % pool.length] : '?'}</span></li>))}
    </ul>
  )
}

/** The one place where the next thing happens. A story step only pre-fills it. */
export function Desk({ order, step, client, chip, act, busy, onSkip }) {
  const { status } = order
  const moving = status === S.Outbound || status === S.Delivered || status === S.Returning
  const expired = order.now > order.deadline
  const tabs = [
    moving && !(status === S.Delivered && expired) && 'handover',
    !expired && 'dispute',
    (status === S.Delivered || status === S.Returned || expired) && 'settle',
    client.sandbox && !expired && 'skip',
    client.sandbox && step?.do === 'draws' && 'draws',
  ].filter(Boolean)
  const [tab, setTab] = useState(tabs.includes(step?.do) ? step.do : tabs[0])
  const shared = { order, step: step?.do === tab ? step : null, client, chip, act, busy }

  if (status === S.Disputed) return <Jury {...shared} step={step} />
  return (
    <section className="panel desk">
      {step?.say && <p className="say">{step.say}</p>}
      <div className="tabs" role="group" aria-label="What happens next">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t === 'handover' && status === S.Delivered ? 'Return it' : TAB_NAMES[t]}</button>
        ))}
      </div>
      {tab === 'handover' && <Handover {...shared} />}
      {tab === 'dispute' && <Report {...shared} />}
      {tab === 'settle' && <Settle {...shared} expired={expired} />}
      {tab === 'skip' && <Skip {...shared} onSkip={onSkip} />}
      {tab === 'draws' && <Draws {...shared} onSkip={onSkip} />}
    </section>
  )
}

function Handover({ order, step, client, chip, act, busy }) {
  const leg = order.nextLeg
  const [giver, receiver] = ROUTE[leg]
  const start = step?.scan ?? {
    condition: order.condition, sealIntact: true, opened: false, weightGrams: order.weightGrams || NORMAL_WEIGHT,
  }
  const [scan, setScan] = useState({ ...start, condition: Math.max(start.condition, order.condition) })
  const evidence = useEvidence(order, step, client)
  const run = (withChip) => () =>
    act('Signing and sending', () =>
      client.handover({ orderId: order.id, leg, scan: { ...scan, evidence: evidence.save() }, chip: withChip }))
  return (
    <>
      <h2>{LEG_NAMES[leg]}: {partyName(giver).toLowerCase()} to {partyName(receiver).toLowerCase()}</h2>
      <ScanForm order={order} leg={leg} scan={scan} onChange={setScan} evidence={evidence} legend="What do both of them see?" />
      {[PARTY.Warehouse, PARTY.Courier].includes(receiver) && scan.condition === order.condition && (
        <div><p>What the {partyName(receiver).toLowerCase()} is told before it signs:</p><Risk order={order} scan={scan} me={receiver} /></div>
      )}
      <Signatures leg={leg} signed={busy ? [1, 1, 1] : []} />
      <div className="row">
        <button data-guide="handover" className="go" disabled={Boolean(busy) || evidence.pending} onClick={run(chip)}>{busy ?? (evidence.pending ? 'Checking the photo' : 'Sign and hand over')}</button>
        <button className="plain" disabled={Boolean(busy)} onClick={run(client.makeChip('a copied sticker'))}>Try it with a copied tag</button>
      </div>
      <p>All three signatures are needed. The chip is simulated in this demo.</p>
    </>
  )
}

/** @param as set when one person reports from their own page */
export function Report({ order, step, client, act, busy, as }) {
  const free = PARTIES.map((_, i) => i).filter((i) => !(order.dispute.claimedBy & (1 << i)))
  const [by, setBy] = useState(as ?? step?.by ?? (free.includes(holderAt(order.nextLeg)) ? holderAt(order.nextLeg) : free[0]))
  const evidence = useEvidence(order, step, client)
  const [problem, setProblem] = useState(step?.problem ?? 0)
  if (!free.length || (as !== undefined && !free.includes(as))) return <p>The one report allowed on this order is already used.</p>
  return (
    <>
      <h2>Something is wrong that the scans do not show</h2>
      {as === undefined && (
        <label className="field">Who is reporting?
          <select value={by} onChange={(e) => setBy(Number(e.target.value))}>
            {free.map((i) => <option key={i} value={i}>{partyName(i)}</option>)}
          </select>
        </label>
      )}
      <label className="field">What is wrong?
        <select value={problem} onChange={(e) => setProblem(Number(e.target.value))}>
          {PROBLEMS.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
      <Evidence evidence={evidence} />
      <p>The report costs {rupees(order.price / 20n)} for the jury. A seller, warehouse or courier found at fault pays it back.</p>
      <button data-guide="report" className="go" disabled={Boolean(busy) || evidence.pending} onClick={() => act('Sending the report', () => client.dispute({ orderId: order.id, by, evidence: evidence.save(PROBLEMS[problem]) }))}>
        {busy ?? (evidence.pending ? 'Checking the photo' : 'Report it to a jury')}
      </button>
    </>
  )
}

export function Settle({ order, step, client, act, busy, expired }) {
  const owner = order.status === S.Returned ? PARTY.Seller : PARTY.Buyer
  const text = order.status === S.Delivered ? 'The buyer keeps the item and does not wait for the return window to end.'
    : order.status === S.Returned ? 'The seller has checked the item and accepts it back.'
    : order.condition === 3 ? 'The clock ran out. The item is already signed as lost, so the signed record decides who pays.'
    : `Time ran out while the ${partyName(holderAt(order.nextLeg)).toLowerCase()} had the item, so it counts as lost there.`
  return (
    <>
      <h2>Close the order and pay everyone</h2>
      <p>{expired && order.status !== S.Outbound && order.status !== S.Returning ? 'The clock has run out, so anyone can close this order.' : text}</p>
      <button data-guide="close" className="go" disabled={Boolean(busy)} onClick={() => act('Paying everyone', () => (expired ? client.settle(order.id, step?.by ?? owner) : client.close(order, owner)))}>{busy ?? 'Close and pay'}</button>
    </>
  )
}

function Skip({ order, client, act, busy, onSkip }) {
  const days = Math.ceil((order.deadline - order.now) / 86400) + 1
  return (
    <>
      <h2>Let the clock run out</h2>
      <p>The {partyName(holderAt(order.nextLeg)).toLowerCase()} has the item. This jumps ahead {days} days, which only the practice chain can do.</p>
      <button data-guide="skip" className="go" disabled={Boolean(busy)} onClick={async () => { if (await act('Skipping ahead', () => client.sandbox.skipTime(days * 86400))) onSkip() }}>{busy ?? `Skip ${days} days`}</button>
    </>
  )
}

function Draws({ order, client, act, busy, onSkip }) {
  return (
    <>
      <h2>Wait for the surprise draw</h2>
      <p>On a public chain there is one draw a day, and it picks one parcel in {ONE_IN}. Most parcels are never picked. This practice chain runs ahead until yours is.</p>
      <button data-guide="skip" className="go" disabled={Boolean(busy)} onClick={async () => { if (await act('Drawing from new blocks', () => waitForPick(client, order))) onSkip() }}>{busy ?? 'Run the draws'}</button>
    </>
  )
}

export function Jury({ order, step, client, act, busy }) {
  const { jurors, round } = order.dispute
  const wanted = step?.do === 'verdict' ? step.verdict : { liable: PARTY.None, condition: order.condition, completeHandover: false }
  const [verdict, setVerdict] = useState(wanted)
  const [votes, setVotes] = useState([true, true, true])
  const [reason, setReason] = useState('')
  const names = new Map(client.jurors.map((j, i) => [j.address, JUROR_NAMES[i]]))
  const held = [PARTY.Seller, PARTY.Warehouse, PARTY.Courier, PARTY.Buyer].filter((i) => order.nextLeg >= i)
  const canComplete = order.nextLeg >= 2 && order.dispute.resumeStatus !== S.Returned
  const newDamage = verdict.liable !== PARTY.None
  const valid = votes.filter(Boolean).length >= 2 && (!newDamage || verdict.condition > order.condition)

  if (!jurors.length) {
    return (
      <section className="panel desk">
        <p className="say">{step?.do === 'draw' ? step.say : 'The clock is stopped. Now a jury is needed.'}</p>
        <h2>Draw a jury</h2>
        <p>Anyone can sit in the pool by posting a bond. People involved in this order cannot be drawn.</p>
        <Seats pool={JUROR_NAMES} drawn={[]} spinning={Boolean(busy)} />
        <button data-guide="draw" className="go" disabled={Boolean(busy)} onClick={() => act('Waiting for the next block, then drawing', () => client.drawJury(order.id))}>{busy ?? 'Draw three jurors'}</button>
      </section>
    )
  }
  const send = () => act('Collecting the jurors\' signatures', () => client.resolve({
    orderId: order.id,
    round,
    verdict: { ...verdict, condition: newDamage ? verdict.condition : order.condition, reason: hashText(reason) },
    jurorAddresses: jurors.filter((_, i) => votes[i]),
  }))
  return (
    <section className="panel desk">
      {step?.say && <p className="say">{step.say}</p>}
      <h2>The jury decides</h2>
      <Seats pool={JUROR_NAMES} drawn={jurors.map((a) => names.get(a) ?? `${a.slice(0, 8)}…`)} />
      <Claim client={client} order={order} />
      <label className="field">What happened?
        <select value={verdict.liable} onChange={(e) => setVerdict({ ...verdict, liable: Number(e.target.value), condition: Math.max(verdict.condition, Math.min(3, order.condition + 1)) })}>
          <option value={PARTY.None}>There is no new damage</option>
          <option value={PARTY.Unknown} disabled={order.clue > 3 && order.suspects.every((i) => i === PARTY.Buyer)}>The damage is real, but nobody can say who did it</option>
          {held.map((i) => <option key={i} value={i}>The {partyName(i).toLowerCase()} did it</option>)}
        </select>
      </label>
      {newDamage && <Conditions legend="How bad is it really?" value={verdict.condition} min={order.condition + 1} onChange={(condition) => setVerdict({ ...verdict, condition })} />}
      {canComplete && (
        <label className="check"><input type="checkbox" checked={verdict.completeHandover} onChange={(e) => setVerdict({ ...verdict, completeHandover: e.target.checked })} /> The {partyName(ROUTE[order.nextLeg][1]).toLowerCase()} wrongly refused to take the item</label>
      )}
      <fieldset className="jurors">
        <legend>Who agrees? Two of three are enough.</legend>
        {jurors.map((a, i) => (
          <label key={a}><input type="checkbox" checked={votes[i]} onChange={(e) => setVotes(votes.map((v, j) => (j === i ? e.target.checked : v)))} /> {names.get(a) ?? `${a.slice(0, 8)}…`}</label>
        ))}
      </fieldset>
      <label className="field">Reason, kept off the chain<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <button data-guide="verdict" className="go" disabled={Boolean(busy) || !valid} onClick={send}>{busy ?? 'Sign the verdict'}</button>
    </section>
  )
}

