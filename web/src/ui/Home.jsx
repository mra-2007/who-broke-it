import { useEffect, useState } from 'react'
import { Belt } from '../scene/Belt.jsx'
import { checkPhotos } from '../ai/photoCheck.js'
import { PRICE_WEI, STATUS, rupees } from '../domain.js'
import { STORIES } from '../stories.js'
import { ROLES } from '../roles.js'

const STOPS = ['Seller', 'Warehouse', 'Courier', 'Buyer']

export function Home({ mode, ready, orders, needsSetup, hasContract, begin, open, enter, cheat, setup }) {
  const stories = STORIES.filter((s) => mode === 'practice' || !s.sandboxOnly)
  return (
    <>
      <Hero />
      <section className="wide doors-section">
        <h2>Pick your side of the parcel</h2>
        <p>Each role has its own page and its own key. Your key is your sign-in, so no company keeps a list of users.</p>
        <ul className="doors">
          {ROLES.map((r) => (
            <li key={r.id}>
              <button className="door" onClick={() => enter(r.id)}>
                <span className="inside">{r.pitch}</span>
                <span className="shutter"><b>{r.name}</b></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="wide">
        <h2>Or watch a case play out</h2>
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
        <h2>Think you can cheat it?</h2>
        <p>Play the company. Forge a signature, drain the vault, bribe a juror. The real contract answers every attempt.</p>
        <button className="go big" onClick={cheat}>Try to cheat</button>
      </section>
    </>
  )
}

function Hero() {
  const [at, setAt] = useState(0)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    if (broken) return
    const timer = setInterval(() => setAt((i) => (i + 1) % STOPS.length), 2600)
    return () => clearInterval(timer)
  }, [broken])
  const party = STOPS[at]
  const loss = rupees((PRICE_WEI * 6n) / 10n)
  return (
    <section className="hero" data-broken={broken}>
      <Belt className="hero-canvas" names={STOPS} at={at} bad={broken ? [at] : []} mode={broken ? 'broken' : 'whole'} />
      <div className="hero-text">
        <h1>{broken ? <>The {party.toLowerCase()} did.</> : 'Who broke it?'}</h1>
        <p>
          {broken
            ? at === 3
              ? `It was signed for as perfect at the door, then it broke. ${loss} comes off the buyer's refund.`
              : `It broke while the ${party.toLowerCase()} had it, so ${loss} leaves the ${party.toLowerCase()}'s bond. Nobody had to ask a marketplace.`
            : 'Returns come back broken and the wrong person pays. Here everyone who touches the parcel signs for it and puts money behind it.'}
        </p>
        <button className="go big" onClick={() => setBroken(!broken)}>{broken ? 'Send another parcel' : 'Break the parcel'}</button>
      </div>
    </section>
  )
}

/** Runs the real photo check on the sample photos. */
function TryTheAi() {
  const [cut, setCut] = useState(50)
  const [state, setState] = useState('idle')
  const [report, setReport] = useState(null)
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
      <div className="slider" data-scanning={state === 'scanning'}>
        <img src="./samples/cup.jpg" alt="Cup and saucer before sealing" />
        <img src="./samples/cup-cracked.jpg" alt="The same cup and saucer after delivery" style={{ clipPath: `inset(0 0 0 ${cut}%)` }} />
        {report?.spots.map((s, i) => <i key={i} className="spot" style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%` }} />)}
        <span className="cut" style={{ left: `${cut}%` }} />
        <input type="range" min="0" max="100" value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label="Slide between the two photos" />
      </div>
      <div>
        <h2>AI spots what changed</h2>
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
        <h2>No clue? Careless firms pay more</h2>
        <p>A cup breaks inside a sealed box and nobody could have seen it. The buyer still gets ₹{total.toLocaleString('en-IN')} back.</p>
        <p>The three firms share the loss by track record. Drag the sliders and watch a firm's share grow with every parcel it has broken.</p>
        <p>An honest firm can avoid a share by opening the box when it takes over.</p>
      </div>
    </section>
  )
}
