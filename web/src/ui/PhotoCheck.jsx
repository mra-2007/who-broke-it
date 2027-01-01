import { useEffect, useState } from 'react'
import { checkPhotos } from '../ai/photoCheck.js'
import { agrees } from '../ai/inspect-rules.js'

const CAUTION = {
  changed: 'If the angle is different, take the photo again before you rely on this.',
  same: 'Small damage can be missed.',
}

export const FINDINGS = {
  different: ['Looks like a different item', true],
  changed: ['The same item, with marks that were not there before', true],
  same: ['The same item, no clear change', false],
  unclear: ['The photos are too different to compare', false],
}

/**
 * Shows both photos and the AI's finding. Runs the check itself unless a saved report is given.
 * `onReport` gets undefined while it runs, then the report, or null if the check failed.
 */
export function PhotoCheck({ before, after, saved = null, onReport }) {
  const [report, setReport] = useState(saved)
  const [state, setState] = useState(saved ? 'saved' : 'running')
  const [error, setError] = useState(null)

  useEffect(() => {
    if (saved) return
    let live = true
    setState('running')
    setReport(null)
    setError(null)
    onReport?.(undefined)
    checkPhotos(before, after).then(
      (r) => { if (live) { setReport(r); setState('done'); onReport?.(r) } },
      (e) => { if (live) { setError(e.message); setState('done'); onReport?.(null) } },
    )
    return () => { live = false }
    // onReport is a state setter
  }, [before, after, saved]) // eslint-disable-line

  const again = async () => {
    setState('running')
    try {
      setState(agrees(report, await checkPhotos(before, after)) ? 'confirmed' : 'disagrees')
    } catch (e) {
      setError(e.message)
      setState('saved')
    }
  }

  const [text, bad] = report ? FINDINGS[report.finding] : ['Comparing the photos on this device…', false]
  return (
    <div className="check-photos">
      <figure><img src={before} alt="Earlier photo" /><figcaption>Earlier photo</figcaption></figure>
      <figure>
        <span className="marked" data-scanning={state === 'running'}>
          <img src={after} alt="New photo" />
          {report?.spots.map((s, i) => <i key={i} className="spot" style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%` }} />)}
        </span>
        <figcaption>New photo</figcaption>
      </figure>
      <div role="status">
        <strong>AI photo check</strong>
        {error ? <p>The check failed: {error} You can carry on without it.</p> : <p data-bad={bad}>{text}</p>}
        {CAUTION[report?.finding] && <p>{CAUTION[report.finding]}</p>}
        {report && <p>{Math.round(report.similarity * 100)}% alike. This is evidence for the jury. It never decides who pays.</p>}
        {saved && state !== 'running' && state !== 'confirmed' && <button type="button" className="plain" onClick={again}>Run the check again</button>}
        {state === 'running' && report && <p>Checking again…</p>}
        {state === 'confirmed' && <p><b>Confirmed.</b> The same model on the same photos gives the same finding.</p>}
        {state === 'disagrees' && <p data-bad="true">This run does not match the saved report.</p>}
      </div>
    </div>
  )
}
