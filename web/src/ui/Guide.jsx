import { useEffect, useRef, useState } from 'react'
import { PAGES, STEPS, findAnswers } from '../guide.js'

/** The button on this page that comes next, found by its `data-guide` name. */
const nextButton = () => {
  for (const name of Object.keys(STEPS)) {
    const button = document.querySelector(`main [data-guide="${name}"]`)
    if (button) return button
  }
  return null
}

/** A small helper behind a button in the header. It reads the page to know what comes next, and never acts by itself. */
export function Guide({ page, seen, onSeen }) {
  const [open, setOpen] = useState(false)
  const [fresh, setFresh] = useState(!seen)
  const [step, setStep] = useState(null)
  const [text, setText] = useState('')
  const toggle = useRef(null)

  useEffect(() => {
    if (!open) return
    const look = () => setStep(nextButton()?.dataset.guide ?? null)
    look()
    const watcher = new MutationObserver(look)
    watcher.observe(document.querySelector('main'), { childList: true, subtree: true, attributes: true, attributeFilter: ['data-guide'] })
    return () => watcher.disconnect()
  }, [open])

  const start = () => {
    setOpen(true)
    setFresh(false)
    onSeen()
  }
  const close = () => {
    setOpen(false)
    toggle.current?.focus()
  }
  const show = () => {
    const button = nextButton()
    if (!button) return
    if (matchMedia('(max-width: 900px)').matches) setOpen(false) // the panel would cover it
    button.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    button.focus({ preventScroll: true })
    button.classList.add('pointed')
    setTimeout(() => button.classList.remove('pointed'), 3000)
  }

  const [title, about] = PAGES[page]
  const [todo, money] = STEPS[step] ?? ['Nothing to press right now. Look around, or pick a role at the top.', null]
  const answers = findAnswers(text)
  return (
    <>
      <button ref={toggle} className="guide-button" aria-expanded={open} aria-controls="guide" onClick={open ? close : start}>
        {open ? 'Close guide' : 'Guide'}{fresh && <i aria-label="new" />}
      </button>
      {open && (
        <aside id="guide" className="guide" aria-label="Guide" onKeyDown={(e) => e.key === 'Escape' && close()}>
          <h2>{title}</h2>
          <p>{about}</p>
          <div className="guide-step" aria-live="polite">
            <h3>Do this next</h3>
            <p>{todo}</p>
            {money && <p><b>Your money:</b> {money}</p>}
            {step && <button className="go" onClick={show}>Show me where</button>}
          </div>
          <label className="field">Ask a question<input value={text} placeholder="refund, broken, deposit" onChange={(e) => setText(e.target.value)} /></label>
          <div className="guide-answers">
            {answers.map((x) => <details key={x.q}><summary>{x.q}</summary><p>{x.a}</p></details>)}
            {!answers.length && <p>No ready answer for that. Try one word, such as refund, damage or fee.</p>}
          </div>
          <p className="small">These answers are written by us, not by a chatbot.</p>
        </aside>
      )}
    </>
  )
}
