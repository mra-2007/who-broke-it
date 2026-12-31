import { useEffect, useState } from 'react'
import { photoWarning } from '../ai/photoCheck.js'
import { keptPhotos, readEvidence, saveEvidence, shrinkPhoto } from '../chain/evidence.js'
import { CONDITIONS, PARTIES, ROUTE, partyName, rupees, seen } from '../domain.js'
import { shareAfter } from '../risk.js'
import { Scribble, Tick } from './motion.jsx'
import { FINDINGS, PhotoCheck } from './PhotoCheck.jsx'

const SAMPLES = [['cup.jpg', 'good cup'], ['cup-cracked.jpg', 'cracked saucer'], ['brick.jpg', 'brick']]
const WARNINGS = {
  dark: 'This photo is too dark to prove anything. Take it again before you sign.',
  blurred: 'This photo looks blurred. Take it again before you sign.',
  reused: 'This is the same picture as one used before. Take a new photo of this item.',
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** A number that runs to its new value. `show` turns it into text. */
export function Count({ value, show = String }) {
  const [shown, setShown] = useState(() => (calm() ? value : value * 0))
  const [last] = useState({ value: shown })
  useEffect(() => {
    const from = last.value
    if (calm() || from === value) { last.value = value; setShown(value); return }
    const start = performance.now()
    let frame = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - start) / 700))
      const eased = 1 - (1 - k) ** 3
      last.value = k === 1 ? value : from + (value - from) * eased
      setShown(last.value)
      if (k < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value, last])
  return show(Math.round(shown))
}

/** The three signature boxes of one handover. Each one is stamped once it is signed. */
export function Signatures({ leg, signed }) {
  const boxes = [...ROUTE[leg].map((p) => PARTIES[p]), 'Item chip']
  return (
    <ul className="signatures" aria-label="Signatures">
      {boxes.map((name, i) => (
        <li key={name} data-signed={Boolean(signed[i])}><span>{name}</span>{signed[i] ? <b style={{ '--i': i }}><span>Signed</span>{i < 2 ? <Scribble i={i} /> : <span className="tap" aria-hidden="true"><i /><i /><i /></span>}<Tick /></b> : <em>Not signed</em>}</li>
      ))}
    </ul>
  )
}

/** What a signed scan says, with its note and photo if they are on this device. */
export function ScanSummary({ scan }) {
  const [proof] = useState(() => readEvidence(scan.evidence))
  return (
    <div className="scan-summary">
      {proof?.photo && <img src={proof.photo} alt="Photo of the item" />}
      <div>
        <strong data-c={Number(scan.condition)}>{seen(scan)}</strong>
        <p>{scan.opened ? 'Box was opened and checked' : 'Box stayed closed'}, seal {scan.sealIntact ? 'whole' : 'broken'}, {scan.weightGrams} g</p>
        {proof?.note && <p>“{proof.note}”</p>}
        {proof?.check && <p>AI photo check: {FINDINGS[proof.check.report.finding][0].toLowerCase()}.</p>}
      </div>
    </div>
  )
}

/** What the seller gets the moment this delivery is signed. */
export function Payday({ order, opened }) {
  const amount = rupees((order.price * (opened ? 90n : 50n)) / 100n)
  return <p className="payday" data-opened={opened}><b>{amount}</b> {opened ? 'goes to the seller the moment you both sign, because you both looked inside. That is 90%.' : `goes to the seller the moment you both sign. Open the box together and it is ${rupees((order.price * 90n) / 100n)}.`}</p>
}

/** Everything one side records about the parcel. */
export function ScanForm({ order, leg, scan, onChange, evidence, legend }) {
  const set = (patch) => onChange({ ...scan, ...patch })
  const giver = partyName(ROUTE[leg][0]).toLowerCase()
  return (
    <>
      <Conditions legend={legend} value={scan.condition} min={order.condition} onChange={(condition) => set({ condition })} />
      <div className="checks">
        <label><input type="checkbox" checked={scan.sealIntact} onChange={(e) => set({ sealIntact: e.target.checked })} /> Seal is whole</label>
        <label><input type="checkbox" checked={scan.opened} onChange={(e) => set({ opened: e.target.checked })} /> Box was opened and checked</label>
        <label>Weight in grams <input type="number" min="1" max="100000" value={scan.weightGrams} onChange={(e) => set({ weightGrams: Math.max(0, Math.min(100000, Math.round(Number(e.target.value)))) })} /></label>
      </div>
      <Evidence evidence={evidence} />
      {leg === 2 && scan.condition === order.condition && order.liabilityBps.every((b) => b === 0) && (
        <Payday order={order} opened={scan.opened} />
      )}
      {scan.condition === order.condition && ['changed', 'different'].includes(evidence.report?.finding) && (
        <p className="warn" role="alert">The AI sees {evidence.report.finding === 'changed' ? 'marks that were' : 'an item that was'} not in the earlier photo, but this scan says nothing changed. Look again before you sign.</p>
      )}
      {scan.condition > order.condition && <p className="warn">Signing this makes the {giver} liable, because the item got worse while they had it.</p>}
    </>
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
export function useEvidence(order, step) {
  const [note, setNote] = useState(step?.note ?? '')
  const [photo, setPhoto] = useState('')
  const [report, setReport] = useState(undefined)
  const [failed, setFailed] = useState(false)
  const [warning, setWarning] = useState(null)
  const [earlier] = useState(() => earlierPhoto(order))
  const read = async (blob, sample = false) => {
    try {
      const next = await shrinkPhoto(blob)
      setPhoto(next)
      setFailed(false)
      setWarning(null)
      setWarning(await photoWarning(next, sample ? [] : keptPhotos())) // samples are reused on purpose
    } catch {
      setFailed(true)
    }
  }
  const sample = step?.photo
  useEffect(() => {
    if (sample) useSample(sample)
  }, [sample]) // eslint-disable-line
  const useSample = (name) => fetch(`./samples/${name}`).then((r) => r.blob()).then((blob) => read(blob, true)).catch(() => setFailed(true))
  const comparing = Boolean(photo && earlier)
  return {
    note, setNote, photo, read, failed, sample, useSample, warning, report, earlier, comparing, setReport,
    pending: Boolean(sample && !photo && !failed) || (comparing && report === undefined),
    save: (prefix = '') =>
      saveEvidence({ note: [prefix, note].filter(Boolean).join(': '), photo, check: comparing && report ? { before: earlier.hash, report } : null }),
  }
}

export function Evidence({ evidence: e }) {
  return (
    <div className="evidence">
      <label>Note<input value={e.note} onChange={(ev) => e.setNote(ev.target.value)} /></label>
      <label>{e.sample ? 'Use your own photo' : 'Photo'}<input type="file" accept="image/*" onChange={(ev) => ev.target.files[0] && e.read(ev.target.files[0])} /></label>
      {e.comparing ? <PhotoCheck before={e.earlier.photo} after={e.photo} onReport={e.setReport} /> : e.photo && <img src={e.photo} alt="Your evidence" />}
      {!e.sample && !e.photo && (
        <p className="samples">No photo at hand? Use a sample: {SAMPLES.map(([file, name]) => <button key={file} type="button" className="plain" onClick={() => e.useSample(file)}>{name}</button>)}</p>
      )}
      {e.warning && <p className="warn" role="alert">{WARNINGS[e.warning]}</p>}
      {e.failed && <p>That photo could not be read.</p>}
      <p>{e.photo && e.sample ? 'This is a sample photo. ' : ''}Photos, notes and the AI report stay on this device. Only a fingerprint goes on the chain.</p>
    </div>
  )
}

export function Conditions({ value, onChange, min, legend }) {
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

/** What a firm takes on by signing, from the same formula as the contract. */
export function Risk({ order, scan, me }) {
  const share = shareAfter(order, scan, me)
  const loss = (order.price * 6n) / 10n
  return (
    <div className="risk">
      <b><Count value={Number((loss * BigInt(Math.round(share * 1e4))) / 10000n)} show={(n) => rupees(BigInt(n))} /></b>
      <p>{scan.opened
        ? 'is your risk for damage from before you. The box was opened, so you only answer for what happens next.'
        : share === 0
        ? 'is your risk for damage from before you. The seal or the weight already changed, and that points to somebody else.'
        : share === 1
        ? 'is what you would pay if the cup is broken inside. The seal or the weight changed while you had it before.'
        : `of a ${rupees(loss)} loss would be yours if the cup turns out broken inside and nobody can say when. Open the box together before you sign, and it is ₹0.`}</p>
    </div>
  )
}
