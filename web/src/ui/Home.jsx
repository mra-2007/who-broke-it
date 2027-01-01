import { useEffect, useRef, useState } from 'react'
import { Film } from '../scene/Film.jsx'
import { calm, Typed, WrittenHeading, useOpening } from '../scene/writing.jsx'
import { checkPhotos } from '../ai/photoCheck.js'
import { PRICE_WEI, STATUS, rupees } from '../domain.js'
import { STORIES } from '../stories.js'
import { ROLES } from '../roles.js'

const STOPS = ['Seller', 'Warehouse', 'Courier', 'Buyer']

export function Home({ mode, ready, orders, needsSetup, hasContract, begin, open, enter, cheat, dashboard, companies, setup, opening, onOpened }) {
  const stories = STORIES.filter((s) => mode === 'practice' || !s.sandboxOnly)
  return (
    <>
      <Journey key={opening} play={Boolean(opening)} onOpened={onOpened} enter={enter} cheat={cheat} />
      <section className="wide" id="sides">
        <WrittenHeading>Pick your side of the parcel</WrittenHeading>
        <p>Each role has its own page and its own key. Your key is your sign-in, so no company keeps a list of users.</p>
        <ul className="doors">
          {ROLES.map((r) => (
            <li key={r.id}>
              <button className="door" onClick={() => enter(r.id)}>
                <img src={`./scenes/${r.id}.jpg`} alt="" loading="lazy" />
                <span><b>{r.name}</b>{r.pitch}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="wide" id="cases">
        <WrittenHeading>Or watch a case play out</WrittenHeading>
        {needsSetup ? (
          <div className="panel">
            <p>{hasContract ? 'To run a case on the testnet you need a throwaway test account with a little free test ETH.' : 'The testnet contract is not set up here yet.'} Practice mode needs nothing.</p>
            <button className="go" onClick={setup}>Set up a test account</button>
          </div>
        ) : (
          <ul className="stories">
            {stories.map((s) => (
              <li key={s.id}>
                <button disabled={!ready} onClick={() => begin(s)}><strong>{s.title}</strong><span>{s.blurb}</span></button>
              </li>
            ))}
          </ul>
        )}
        {orders.length > 0 && (
          <p className="recent">Recent orders: {orders.map((o) => <button key={o.id} className="plain" onClick={() => open(o.id)}>{o.id} {STATUS[o.status].toLowerCase()}</button>)}</p>
        )}
      </section>
      <TryTheAi />
      <TryTheSplit />
      <section className="wide dare">
        <WrittenHeading>See where a company loses money</WrittenHeading>
        <p>Signed handovers add up. The dashboard shows which courier, warehouse or route costs the most, with sample data.</p>
        <div className="row"><button className="big" onClick={dashboard}>Open the dashboard</button><button className="plain" onClick={companies}>Connect your own scanners</button></div>
      </section>
      <section className="wide dare">
        <WrittenHeading>Think you can cheat it?</WrittenHeading>
        <p>Play the company. Forge a signature, drain the vault, bribe a juror. The real contract should block you every time.</p>
        <button className="go big" onClick={cheat}>Try to cheat</button>
      </section>
    </>
  )
}

const INTRO = 'Returns come back broken, and the wrong person pays. Here everyone who touches a parcel signs for it and puts money behind it.'

/** One parcel, from the seller's hands to the moment it breaks. `at` is the stop where each scene plays. */
const SCENES = [
  { at: 0, shot: 'open' },
  { at: 0, shot: 'close', title: 'The seller seals it', text: 'They lock a deposit before anyone can buy, so a refund is always covered.' },
  { at: 1, shot: 'follow', title: 'The warehouse signs', text: 'The giver, the receiver and the item\'s chip sign the same scan. A copied label is refused.' },
  { at: 2, shot: 'low', title: 'The courier knows the risk', text: 'Before signing, they see what a sealed box could cost them. Opening it together clears them of older damage.' },
  { at: 3, shot: 'high', title: 'The buyer checks', text: 'An AI on their own device compares the photos and marks what changed. It never decides who pays.' },
  { at: 3, shot: 'close', broken: true, title: 'Then it breaks', text: 'The record shows who had it. The contract pays from money that was locked before anything went wrong.' },
]

/** The front page is one long shot. Scrolling moves the parcel to the next scene. */
function Journey({ play, onOpened, enter, cheat }) {
  const road = useRef(null), canvas = useRef(null)
  const [i, setI] = useState(0)
  const n = useOpening({ hero: road, canvas, text: INTRO, play, onOpened })
  useEffect(() => {
    const follow = () => {
      if (!road.current) return
      const { top, height } = road.current.getBoundingClientRect()
      const p = -top / (height - innerHeight)
      setI(Math.min(SCENES.length - 1, Math.max(0, Math.floor(p * SCENES.length))))
    }
    follow()
    addEventListener('scroll', follow, { passive: true })
    addEventListener('resize', follow)
    return () => { removeEventListener('scroll', follow); removeEventListener('resize', follow) }
  }, [])
  const scene = SCENES[i]
  const last = i === SCENES.length - 1
  return (
    <section className="journey" ref={road} style={{ '--scenes': SCENES.length }}>
      <div className="shot">
        <Film className="shot-canvas" names={STOPS} at={scene.at} shot={scene.shot} bad={scene.broken ? [scene.at] : []} mode={scene.broken ? 'broken' : 'whole'} lightsUp={play} />
        <canvas className="light" ref={canvas} aria-hidden="true" />
        <div className="line intro" data-on={i === 0} inert={i !== 0}>
          <h1>Who broke it?</h1>
          <p><Typed text={INTRO} n={n} /></p>
          <div className="row">
            <button className="go big" data-guide="start" onClick={() => enter('seller')}>Start an order</button>
            <button className="big" onClick={() => document.getElementById('sides').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })}>Pick another role</button>
          </div>
        </div>
        {SCENES.slice(1).map((s, k) => (
          <div key={s.title} className="line" data-on={i === k + 1} data-past={i > k + 1} inert={i !== k + 1}>
            <h2>{s.title}</h2>
            <p>{s.text}</p>
            {s.broken && <div className="row"><button className="go big" onClick={() => enter('seller')}>Start an order</button><button className="big" onClick={cheat}>Try to cheat</button></div>}
          </div>
        ))}
        <p className="hint" aria-hidden="true" data-on={!last}>{play && n !== Infinity ? 'Press any key to skip' : 'Scroll to follow the parcel'}</p>
      </div>
    </section>
  )
}

/** Runs the real photo check on the sample photos. */
function TryTheAi() {
  const [cut, setCut] = useState(50)
  const [state, setState] = useState('idle')
  const [report, setReport] = useState(null)
  const photo = useRef(null)
  const touched = useRef(false)
  // The first time the photo comes into view, the divider moves on its own to show that it can.
  useEffect(() => {
    if (calm()) return
    let frame = 0
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      seen.disconnect()
      const start = performance.now()
      frame = requestAnimationFrame(function step(t) {
        const k = Math.min(1, Math.max(0, (t - start) / 1900))
        if (touched.current) return
        setCut(50 + 42 * Math.cos(k * Math.PI * 1.5) * (1 - k))
        if (k < 1) frame = requestAnimationFrame(step)
      })
    }, { threshold: 0.6 })
    seen.observe(photo.current)
    return () => { seen.disconnect(); cancelAnimationFrame(frame) }
  }, [])
  const run = async () => {
    setState('scanning')
    setReport(null)
    try {
      setReport(await checkPhotos('./samples/cup.jpg', './samples/cup-cracked.jpg'))
      setState('done')
    } catch {
      setState('failed')
    }
  }
  return (
    <section className="wide split-view">
      <div className="slider" ref={photo} data-scanning={state === 'scanning'}>
        <img src="./samples/cup.jpg" alt="Cup and saucer before sealing" />
        <img src="./samples/cup-cracked.jpg" alt="The same cup and saucer after delivery" style={{ clipPath: `inset(0 0 0 ${cut}%)` }} />
        {report?.spots.map((s, i) => <i key={i} className="spot" style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%` }} />)}
        <span className="cut" style={{ left: `${cut}%` }} />
        <input type="range" min="0" max="100" value={cut} onChange={(e) => { touched.current = true; setCut(Number(e.target.value)) }} aria-label="Slide between the two photos" />
      </div>
      <div>
        <WrittenHeading>AI spots what changed</WrittenHeading>
        <p>Drag across the photo. The left side was taken before sealing, the right side after delivery.</p>
        <p>The AI lines the two up and marks what is new. It runs on your own device, so photos stay private and each check is free. Its report is fingerprinted on the blockchain, so anyone with the photos can run it again. It gives evidence and never decides who pays.</p>
        <button className="go" disabled={state === 'scanning'} onClick={run}>{state === 'scanning' ? 'Scanning' : 'Scan for damage'}</button>
        <p role="status" className="finding">
          {state === 'done' && (report.finding === 'changed' ? `Found ${report.spots.length} ${report.spots.length === 1 ? 'area' : 'areas'} that changed.` : 'No clear change found.')}
          {state === 'failed' && 'The scan could not run in this browser.'}
        </p>
        <p className="small">Sample photos. The crack was drawn on for this demo.</p>
      </div>
    </section>
  )
}

/** The contract's own formula for damage that nobody can explain. */
function TryTheSplit() {
  const [losses, setLosses] = useState([0, 1, 6])
  const risk = losses.map((n) => 2 + n)
  const sum = risk.reduce((a, b) => a + b, 0)
  const total = Number((PRICE_WEI * 6n) / 10n / (PRICE_WEI / 2000n))
  return (
    <section className="wide split-view flip">
      <div className="firms">
        {['Seller', 'Warehouse', 'Courier'].map((name, i) => (
          <label key={name}>
            <span><b>{name}</b> {losses[i]} {losses[i] === 1 ? 'loss' : 'losses'} in 100 parcels</span>
            <span className="share" style={{ '--share': risk[i] / sum }}><b>₹{Math.round((total * risk[i]) / sum).toLocaleString('en-IN')}</b></span>
            <input type="range" min="0" max="20" value={losses[i]} onChange={(e) => setLosses(losses.map((n, j) => (j === i ? Number(e.target.value) : n)))} />
          </label>
        ))}
      </div>
      <div>
        <WrittenHeading>No clue? Careless firms pay more</WrittenHeading>
        <p>A cup breaks inside a sealed box and nobody could have seen it. The buyer still gets ₹{total.toLocaleString('en-IN')} back.</p>
        <p>The three firms share the loss by track record. Drag the sliders and watch a firm's share grow with every parcel it has broken.</p>
        <p>An honest firm can avoid a share by opening the box when it takes over.</p>
      </div>
    </section>
  )
}
