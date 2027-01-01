import { useEffect, useState } from 'react'
import { photoWarning, readCode } from '../ai/photoCheck.js'
import { keptPhotos, readEvidence, saveEvidence, shrinkPhoto } from '../chain/evidence.js'
import { CONDITIONS, PARTIES, ROUTE, partyName, rupees, seen } from '../domain.js'
import { MAX_AGE, checkCode, codeText, drawCode, plainSerial } from '../liveCode.js'
import { ONE_IN, surpriseChecks } from '../surprise.js'
import { shareAfter } from '../risk.js'
import { QrCode } from './Item.jsx'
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
/** Which handovers of an order had a surprise check, and if one is due now. */
export function useSurprise(client, order) {
  const [checks, setChecks] = useState({ done: [], due: null })
  useEffect(() => {
    let on = true
    surpriseChecks(client, order).then((c) => on && setChecks(c), () => {})
    return () => { on = false }
  }, [client, order])
  return checks
}

/** Shown before both people sign. */
function SurpriseDue({ client, order, opened }) {
  const { due } = useSurprise(client, order)
  if (due === null) return null
  return (
    <div className="surprise" role="status">
      <b>Surprise check: open this box together</b>
      <p>Block {due} picked this parcel. Each draw picks one in {ONE_IN}, and no company can choose or know it in advance. {opened ? 'You ticked that the box was opened, so the check will be on record.' : 'If you sign without opening it, the record shows that the check was skipped.'}</p>
    </div>
  )
}

export function ScanForm({ order, leg, scan, onChange, evidence, legend }) {
  const set = (patch) => onChange({ ...scan, ...patch })
  const giver = partyName(ROUTE[leg][0]).toLowerCase()
  return (
    <>
      <SurpriseDue client={evidence.client} order={order} opened={scan.opened} />
      <Conditions legend={legend} value={scan.condition} min={order.condition} onChange={(condition) => set({ condition })} />
      <div className="checks">
        <label><input type="checkbox" checked={scan.sealIntact} onChange={(e) => set({ sealIntact: e.target.checked })} /> Seal is whole</label>
        <label><input type="checkbox" checked={scan.opened} onChange={(e) => set({ opened: e.target.checked })} /> Box was opened and checked</label>
        <label>Weight in grams <input type="number" min="1" max="100000" value={scan.weightGrams} onChange={(e) => set({ weightGrams: Math.max(0, Math.min(100000, Math.round(Number(e.target.value)))) })} /></label>
      </div>
      <Evidence evidence={evidence} inside={leg === 0 || scan.opened} />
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

/** The serial number written down first, which is the one that was packed. */
function packedSerial(order) {
  for (const e of order.history) {
    const serial = e.name === 'HandedOver' && readEvidence(e.args.scan.evidence)?.serial
    if (serial) return serial
  }
  return null
}

/** Note, photo and AI check of one step. `save` returns the hash that goes on the chain. */
export function useEvidence(order, step, client) {
  const [note, setNote] = useState(step?.note ?? '')
  const [photo, setPhoto] = useState('')
  const [report, setReport] = useState(undefined)
  const [failed, setFailed] = useState(false)
  const [warning, setWarning] = useState(null)
  const [earlier] = useState(() => earlierPhoto(order))
  const [serial, setSerial] = useState(step?.serial ?? '')
  const [packed] = useState(() => packedSerial(order))
  const [live, setLive] = useState(null) // what the live code in the photo says, once it was looked for
  const leg = order.nextLeg
  const read = async (blob, sample = false, lookForCode = !sample) => {
    try {
      let next = await shrinkPhoto(blob), found = null
      if (lookForCode) {
        const large = await shrinkPhoto(blob, 960)
        const code = await readCode(large).catch(() => null)
        if (code) next = large
        found = { simulated: sample, text: code?.text, ...(await checkCode(client.provider, { text: code?.text, address: client.address, orderId: order.id, leg, now: order.now })) }
      }
      setLive(found)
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
  /** Puts a live code into the sample photo, for people who have no second phone at hand. */
  const simulate = async (text) => read(await sampleWithCode(`./samples/${sample ?? 'cup.jpg'}`, text), true, true)
  const comparing = Boolean(photo && earlier)
  return {
    note, setNote, photo, read, failed, sample, useSample, simulate, live, client, orderId: order.id, leg, serial, setSerial, packed, warning, report, earlier, comparing, setReport,
    pending: Boolean(sample && !photo && !failed) || (comparing && report === undefined),
    save: (prefix = '') =>
      saveEvidence({ note: [prefix, note].filter(Boolean).join(': '), photo, check: comparing && report ? { before: earlier.hash, report } : null, live: live?.time ? live.text : '', serial: plainSerial(serial) }),
  }
}

export function Evidence({ evidence: e, inside = true }) {
  const typed = plainSerial(e.serial)
  return (
    <div className="evidence">
      <label>Note<input value={e.note} onChange={(ev) => e.setNote(ev.target.value)} /></label>
      {inside && e.earlier && !e.photo && (
        <figure className="earlier"><img src={e.earlier.photo} alt="Earlier photo of this item" /><figcaption><b>Match this photo.</b> Same side, same distance, same light. A different angle can look like damage.</figcaption></figure>
      )}
      <label>{e.sample ? 'Use your own photo' : 'Photo'}<input type="file" accept="image/*" onChange={(ev) => ev.target.files[0] && e.read(ev.target.files[0])} /></label>
      {e.comparing ? <PhotoCheck before={e.earlier.photo} after={e.photo} onReport={e.setReport} /> : e.photo && <img src={e.photo} alt="Your evidence" />}
      {!e.sample && !e.photo && (
        <p className="samples">No photo at hand? Use a sample: {SAMPLES.map(([file, name]) => <button key={file} type="button" className="plain" onClick={() => e.useSample(file)}>{name}</button>)}</p>
      )}
      {e.warning && <p className="warn" role="alert">{WARNINGS[e.warning]}</p>}
      {e.failed && <p>That photo could not be read.</p>}
      <LiveCode evidence={e} />
      {inside && <label>{e.packed ? 'Serial number you see now' : 'Serial number or IMEI, if it has one'}<input value={e.serial} autoComplete="off" spellCheck="false" onChange={(ev) => e.setSerial(ev.target.value)} /></label>}
      {inside && e.packed && typed && (typed === e.packed
        ? <p className="match" role="status"><b>Same serial number</b> as the item that was packed.</p>
        : <p className="warn" role="alert">This is not the item that was packed. Its serial number ended in {e.packed.slice(-4)}, and this one ends in {typed.slice(-4)}. It may be a fake or another seller's unit.</p>)}
      <p>{e.photo && e.sample ? 'This is a sample photo. ' : ''}Photos, notes, serial numbers and the AI report stay on this device. Only a fingerprint goes on the chain.</p>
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

const CODE_PROBLEMS = {
  none: 'No live code could be read in this photo, so its time is not proven. Hold the code flat and closer, and try again. You can also carry on without it.',
  other: 'The code in this photo belongs to another order or step, so the time is not proven.',
  fake: 'The code in this photo does not match the chain, so the time is not proven.',
  old: 'The code in this photo is more than 30 minutes old. Take a new photo to prove the time.',
}
const day = (seconds) => new Date(seconds * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const gap = (s) => (s < 90 ? `${Math.max(0, s)} seconds` : s < 5400 ? `${Math.round(s / 60)} minutes` : s < 172800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86400)} days`)
const clock = (seconds) => new Date(seconds * 1000).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })

/** On a public chain the newest block can still be replaced, which would make an honest code look fake. */
const newBlock = async (client) => client.provider.getBlock(client.sandbox ? 'latest' : (await client.provider.getBlockNumber()) - 2)

/** The newest code for one step of an order. It changes with every block. */
export function useLiveCode(client, orderId, leg, on = true) {
  const [text, setText] = useState(null)
  useEffect(() => {
    if (!on) return
    let live = true
    const read = () => newBlock(client).then((block) => live && setText(codeText({ address: client.address, orderId, leg, block })), () => {})
    read()
    const timer = setInterval(read, 12_000)
    return () => { live = false; clearInterval(timer) }
  }, [client, orderId, leg, on])
  return text
}

/** Proves that a photo is new: a code that did not exist before has to be in the picture. */
function LiveCode({ evidence: e }) {
  const [open, setOpen] = useState(false)
  const text = useLiveCode(e.client, e.orderId, e.leg, open)
  return (
    <div className="live-code">
      {!open && !e.live?.time && <button type="button" className="plain" onClick={() => setOpen(true)}>Prove this photo is new</button>}
      {open && !e.live?.time && text && (
        <figure>
          <QrCode text={text} label="Live code for this step" />
          <figcaption>
            <b>Put this code in the photo, next to the item.</b>
            <span>It did not exist until a moment ago, and it changes with every block. So an old photo does not have it.</span>
            {!e.client.sandbox && <a href={`#live/code/${e.orderId}`} target="_blank" rel="noreferrer">Show it on the other person's phone</a>}
            <button type="button" className="plain" onClick={() => e.simulate(text)}>No camera? Simulate it on the sample photo</button>
          </figcaption>
        </figure>
      )}
      {e.live?.time && <p className="match" role="status"><b>Live code found.</b> It was made at {clock(e.live.time)}, so the photo was taken after that, unless somebody edited the code in.{e.live.simulated && ' Here we drew it onto a sample photo.'} The AI does not compare the part of the item behind the code.</p>}
      {open && e.live?.problem && <p className="warn" role="alert">{CODE_PROBLEMS[e.live.problem]}</p>}
    </div>
  )
}

/** For anybody who checks the record later: the code in the photo gives the earliest time, the chain gives the latest. */
export function Freshness({ client, order, event, leg, proof }) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    let on = true
    const check = async () => {
      const seen = await readCode(proof.photo)
      const code = seen?.text === proof.live ? await checkCode(client.provider, { text: proof.live, address: client.address, orderId: order.id, leg }) : { problem: 'none' }
      const recorded = await client.provider.getBlock(event.block)
      return code.problem ? code : { from: code.time, to: recorded.timestamp }
    }
    check().then((r) => on && setResult(r), () => {})
    return () => { on = false }
  }, [client, order.id, event, leg, proof])
  if (!result) return null
  if (result.problem) return <span className="warn">The time of this photo is not proven.</span>
  const wait = result.to - result.from
  const times = `Made on ${day(result.from)} at ${clock(result.from)}, and the photo was locked on the chain ${gap(wait)} later.`
  return wait > MAX_AGE
    ? <span className="warn"><b>This code was already old.</b> {times} The photo may not show the item at this step.</span>
    : <span className="match"><b>Live code checked.</b> {times}</span>
}

/** Draws a card with the code onto a sample photo. */
async function sampleWithCode(url, text) {
  const image = await createImageBitmap(await (await fetch(url)).blob())
  const size = 960, side = Math.min(image.width, image.height)
  const canvas = new OffscreenCanvas(size, size)
  const g = canvas.getContext('2d')
  g.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size)
  const { n, path } = drawCode(text)
  const scale = 215 / (n + 8)
  g.translate(38, 690)
  g.rotate(0.06)
  g.fillStyle = '#f6f4ee'
  g.fillRect(0, 0, 215, 215)
  g.scale(scale, scale)
  g.translate(4, 4)
  g.fillStyle = '#161616'
  g.fill(new Path2D(path))
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
}
