import { useEffect, useState } from 'react'
import { id as hashText } from 'ethers'
import { JUROR_NAMES } from '../chain/client.js'
import { readEvidence, saveEvidence, shrinkPhoto } from '../chain/evidence.js'
import { PhotoCheck } from './PhotoCheck.jsx'
import {
  CONDITIONS, LEG_NAMES, NORMAL_WEIGHT, PARTIES, PARTY, ROUTE, S, holderAt, partyName, rupees,
} from '../domain.js'

const PROBLEMS = ['Damaged', 'Swapped for something else', 'Fake', 'Another seller\'s stock']
const TAB_NAMES = { handover: 'Hand over', dispute: 'Report a problem', settle: 'Close the order', skip: 'Skip time' }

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
    </section>
  )
}

/** The newest earlier evidence of this order that has a photo on this device. */
function earlierPhoto(order) {
  const hashes = order.history.map((e) => (e.name === 'HandedOver' ? e.args.scan.evidence : e.name === 'DisputeOpened' ? e.args.evidence : null))
  for (const hash of hashes.reverse()) {
    const photo = hash && readEvidence(hash)?.photo
    if (photo) return { hash, photo }
  }
  return null
}

/** Note, photo and AI check of one step. `save` returns the hash that goes on the chain. */
function useEvidence(order, step) {
  const [note, setNote] = useState(step?.note ?? '')
  const [photo, setPhoto] = useState('')
  const [report, setReport] = useState(undefined)
  const [failed, setFailed] = useState(false)
  const [earlier] = useState(() => earlierPhoto(order))
  const read = async (blob) => {
    try {
      setPhoto(await shrinkPhoto(blob))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  const sample = step?.photo
  useEffect(() => {
    if (sample) fetch(`./samples/${sample}`).then((r) => r.blob()).then(read).catch(() => setFailed(true))
  }, [sample])
  const comparing = Boolean(photo && earlier)
  return {
    note, setNote, photo, read, failed, sample, earlier, comparing, setReport,
    pending: Boolean(sample && !photo && !failed) || (comparing && report === undefined),
    save: (prefix = '') =>
      saveEvidence({ note: prefix + note, photo, check: comparing && report ? { before: earlier.hash, report } : null }),
  }
}

function Evidence({ evidence: e }) {
  return (
    <div className="evidence">
      <label>Note<input value={e.note} onChange={(ev) => e.setNote(ev.target.value)} /></label>
      <label>{e.sample ? 'Use your own photo' : 'Photo'}<input type="file" accept="image/*" onChange={(ev) => ev.target.files[0] && e.read(ev.target.files[0])} /></label>
      {e.comparing ? <PhotoCheck before={e.earlier.photo} after={e.photo} onReport={e.setReport} /> : e.photo && <img src={e.photo} alt="Your evidence" />}
      {e.failed && <p>That photo could not be read.</p>}
      <p>{e.photo && e.sample ? 'This is a sample photo. ' : ''}Photos, notes and the AI report stay on this device. Only a fingerprint goes on the chain.</p>
    </div>
  )
}

function Conditions({ value, onChange, min, legend }) {
  return (
    <fieldset className="conditions">
      <legend>{legend}</legend>
      {CONDITIONS.map((c, i) => (
        <label key={c.name} data-c={i}>
          <input type="radio" name="condition" checked={value === i} disabled={i < min} onChange={() => onChange(i)} />
          <strong>{c.name}</strong><span>{c.hint}</span>
        </label>
      ))}
    </fieldset>
  )
}

function Handover({ order, step, client, chip, act, busy }) {
  const leg = order.nextLeg
  const [giver, receiver] = ROUTE[leg]
  const start = step?.scan ?? {
    condition: order.condition, sealIntact: true, opened: false, weightGrams: order.weightGrams || NORMAL_WEIGHT,
  }
  const [scan, setScan] = useState({ ...start, condition: Math.max(start.condition, order.condition) })
  const evidence = useEvidence(order, step)
  const set = (patch) => setScan({ ...scan, ...patch })
  const run = (withChip) => () =>
    act('Signing and sending', () =>
      client.handover({ orderId: order.id, leg, scan: { ...scan, evidence: evidence.save() }, chip: withChip }))
  return (
    <>
      <h2>{LEG_NAMES[leg]}: {partyName(giver).toLowerCase()} to {partyName(receiver).toLowerCase()}</h2>
      <Conditions legend="What do both of them see?" value={scan.condition} min={order.condition} onChange={(condition) => set({ condition })} />
      <div className="checks">
        <label><input type="checkbox" checked={scan.sealIntact} onChange={(e) => set({ sealIntact: e.target.checked })} /> Seal is whole</label>
        <label><input type="checkbox" checked={scan.opened} onChange={(e) => set({ opened: e.target.checked })} /> Box was opened and checked</label>
        <label>Weight in grams <input type="number" min="1" max="100000" value={scan.weightGrams} onChange={(e) => set({ weightGrams: Math.max(0, Math.min(100000, Math.round(Number(e.target.value)))) })} /></label>
      </div>
      <Evidence evidence={evidence} />
      {leg === 2 && scan.condition === order.condition && order.liabilityBps.every((b) => b === 0) && (
        <p><strong>Open it together: the seller gets 90% now. Leave it sealed: 50% now.</strong></p>
      )}
      {scan.condition > order.condition && <p className="warn">Signing this makes the {partyName(giver).toLowerCase()} liable, because the item got worse while they had it.</p>}
      <div className="row">
        <button className="go" disabled={Boolean(busy) || evidence.pending} onClick={run(chip)}>{busy ?? (evidence.pending ? 'Checking the photo' : 'Sign and hand over')}</button>
        <button className="plain" disabled={Boolean(busy)} onClick={run(client.makeChip('a copied sticker'))}>Try it with a copied tag</button>
      </div>
      <p>Three signatures are needed: {partyName(giver).toLowerCase()}, {partyName(receiver).toLowerCase()} and the chip in the item. The chip is simulated in this demo.</p>
    </>
  )
}

function Report({ order, step, client, act, busy }) {
  const free = PARTIES.map((_, i) => i).filter((i) => !(order.dispute.claimedBy & (1 << i)))
  const [by, setBy] = useState(step?.by ?? (free.includes(holderAt(order.nextLeg)) ? holderAt(order.nextLeg) : free[0]))
  const evidence = useEvidence(order, step)
  const [problem, setProblem] = useState(step?.problem ?? 0)
  if (!free.length) return <p>Everyone has already used their one report on this order.</p>
  return (
    <>
      <h2>Something is wrong that the scans do not show</h2>
      <label className="field">Who is reporting?
        <select value={by} onChange={(e) => setBy(Number(e.target.value))}>
          {free.map((i) => <option key={i} value={i}>{partyName(i)}</option>)}
        </select>
      </label>
      <label className="field">What is wrong?
        <select value={problem} onChange={(e) => setProblem(Number(e.target.value))}>
          {PROBLEMS.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
      <Evidence evidence={evidence} />
      <p>The report costs {rupees(order.price / 20n)} for the jury. A seller, warehouse or courier found at fault pays it back.</p>
      <button className="go" disabled={Boolean(busy) || evidence.pending} onClick={() => act('Sending the report', () => client.dispute({ orderId: order.id, by, evidence: evidence.save(`${PROBLEMS[problem]}: `) }))}>
        {busy ?? (evidence.pending ? 'Checking the photo' : 'Report it to a jury')}
      </button>
    </>
  )
}

function Settle({ order, step, client, act, busy, expired }) {
  const owner = order.status === S.Returned ? PARTY.Seller : PARTY.Buyer
  const text = order.status === S.Delivered ? 'The buyer keeps the item and does not wait for the return window to end.'
    : order.status === S.Returned ? 'The seller has checked the item and accepts it back.'
    : `Time ran out while the ${partyName(holderAt(order.nextLeg)).toLowerCase()} had the item, so it counts as lost there.`
  return (
    <>
      <h2>Close the order and pay everyone</h2>
      <p>{expired && order.status !== S.Outbound && order.status !== S.Returning ? 'The clock has run out, so anyone can close this order.' : text}</p>
      <button className="go" disabled={Boolean(busy)} onClick={() => act('Paying everyone', () => client.settle(order.id, step?.by ?? owner))}>{busy ?? 'Close and pay'}</button>
    </>
  )
}

function Skip({ order, client, act, busy, onSkip }) {
  const days = Math.ceil((order.deadline - order.now) / 86400) + 1
  return (
    <>
      <h2>Let the clock run out</h2>
      <p>The {partyName(holderAt(order.nextLeg)).toLowerCase()} has the item. This jumps ahead {days} days, which only the practice chain can do.</p>
      <button className="go" disabled={Boolean(busy)} onClick={async () => { if (await act('Skipping ahead', () => client.sandbox.skipTime(days * 86400))) onSkip() }}>{busy ?? `Skip ${days} days`}</button>
    </>
  )
}

/** What the jury was sent: the claim, the photos and the AI report, checked against the chain. */
function Claim({ order }) {
  const opened = order.history.filter((e) => e.name === 'DisputeOpened').at(-1)
  const [claim] = useState(() => readEvidence(opened.args.evidence))
  const [before] = useState(() => (claim?.check ? readEvidence(claim.check.before) : null))
  if (!claim) return <p>The claim's evidence is not on this device.</p>
  return (
    <>
      <p>The claim: “{claim.note}” {claim.matches ? 'It matches the fingerprint on the chain.' : 'It does not match the fingerprint on the chain.'}</p>
      {before?.photo && <PhotoCheck before={before.photo} after={claim.photo} saved={claim.check.report} />}
    </>
  )
}

function Jury({ order, step, client, act, busy }) {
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
        <button className="go" disabled={Boolean(busy)} onClick={() => act('Waiting for the next block, then drawing', () => client.drawJury(order.id))}>{busy ?? 'Draw three jurors'}</button>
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
      <Claim order={order} />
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
      <button className="go" disabled={Boolean(busy) || !valid} onClick={send}>{busy ?? 'Sign the verdict'}</button>
    </section>
  )
}

