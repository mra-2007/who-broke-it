import { useState } from 'react'
import { checkPhotos } from '../ai/photoCheck.js'
import { photosOf, trace } from '../ai/trace.js'
import { readEvidence } from '../chain/evidence.js'
import { LEG_NAMES, partyName } from '../domain.js'

const list = (names) => names.join(', ').replace(/, ([^,]*)$/, ' or $1')

/** The AI walks along the photos of an order and points at the first one that changed. */
export function Detective({ order }) {
  const [steps] = useState(() => photosOf(order, readEvidence))
  const [at, setAt] = useState(null) // the photo being checked
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  if (steps.length < 2) return null

  const run = async () => {
    setResult(null)
    setError(null)
    try {
      setResult(await trace(steps, checkPhotos, setAt))
    } catch (e) {
      setError(e.message)
    } finally {
      setAt(null)
    }
  }
  const stateOf = (i) => {
    if (result?.broke === i) return 'broke'
    if (i === 0) return 'clean'
    const finding = result?.findings[i]?.finding
    return finding === 'same' ? 'clean' : finding ?? null
  }
  return (
    <section className="panel">
      <h2>AI detective</h2>
      <p>It compares every photo with the first one and finds where the damage first shows.</p>
      <div className="film" data-checking={at !== null}>
        {steps.map((s, i) => (
          <figure key={i} data-state={stateOf(i)} data-now={at === i}>
            <span className="marked" data-scanning={at === i}>
              <img src={s.photo} alt="" />
              {result?.findings[i]?.spots.map((b, k) => <i key={k} className="spot" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }} />)}
            </span>
            <figcaption><b>{s.claim ? 'The report' : LEG_NAMES[s.leg]}</b>{{ clean: i ? 'No clear change' : 'First photo', broke: result?.findings[i]?.finding === 'different' ? 'Looks like a different item' : 'Changed', unclear: 'Too different to compare' }[stateOf(i)]}</figcaption>
          </figure>
        ))}
      </div>
      <div role="status">
        {error && <p>The check failed: {error}</p>}
        {result && (result.broke === null
          ? <p>No photo shows a clear change.</p>
          : <p className="case-closed">It changed while the {list(result.holders.map((p) => partyName(p).toLowerCase()))} had it.</p>)}
      </div>
      <button className="go" disabled={at !== null} onClick={run}>{at !== null ? `Checking photo ${at + 1} of ${steps.length}` : result ? 'Run it again' : 'Find where it broke'}</button>
      <p className="small">This runs on your device. It is a lead, not a verdict: the signatures and the jury decide who pays.</p>
    </section>
  )
}
