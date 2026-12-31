import { useRef } from 'react'
import { Film } from '../scene/Film.jsx'
import { calm } from '../scene/writing.jsx'

const STOPS = ['Seller', 'Warehouse', 'Courier', 'Buyer']

/** The top of a page: its title over the scene. The parcel stands with whoever has it now. */
export function Stage({ title, children, names = STOPS, at = 0, bad = [], mode = 'whole', scan = false, foot }) {
  return (
    <header className="stage">
      <Film className="stage-canvas" names={names} at={at} bad={bad} mode={mode} scan={scan} />
      <div className="stage-text"><h1>{title}</h1>{children}</div>
      {foot}
    </header>
  )
}

/** Bars drawn from an address, so that every key has its own. */
function Bars({ code }) {
  let x = 0
  const bars = [...code.slice(2)].flatMap((c, i) => {
    const v = parseInt(c, 16)
    const bar = [x, 1 + (v & 3)]
    x += bar[1] + 1 + (v >> 2)
    return [<rect key={i} x={bar[0]} width={bar[1]} height="40" />]
  })
  return <svg className="bars-code" viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" aria-hidden="true">{bars}</svg>
}

/** A card for a key or a chip. It leans towards the pointer, and light moves across it. */
export function Label({ kind, name, code, children }) {
  const el = useRef(null)
  const lean = (e) => {
    if (calm()) return
    const r = el.current.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    for (const [name, value] of [['--rx', `${(y - 0.5) * -10}deg`], ['--ry', `${(x - 0.5) * 14}deg`], ['--lx', `${x * 100}%`], ['--ly', `${y * 100}%`]]) el.current.style.setProperty(name, value)
  }
  const rest = () => { for (const name of ['--rx', '--ry', '--lx', '--ly']) el.current.style.removeProperty(name) }
  return (
    <div className="ship" ref={el} onPointerMove={lean} onPointerLeave={rest}>
      <div className="ship-card">
        <p>{kind}</p>
        <strong>{name}</strong>
        {code ? <><Bars code={code} /><code>{code}</code></> : <div className="ship-blank" />}
        {children}
      </div>
    </div>
  )
}

/** How far a parcel has come, as a small track. */
export function Mini({ at, bad, back }) {
  return (
    <ol className="mini" data-back={back} aria-label={`With the ${STOPS[at].toLowerCase()}`}>
      {STOPS.map((s, i) => <li key={s} data-here={i === at} data-bad={bad && i === at}>{s}</li>)}
    </ol>
  )
}
