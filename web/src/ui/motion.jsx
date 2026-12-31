import { useEffect, useRef, useState } from 'react'
import { calm } from '../scene/writing.jsx'

/** A tick that draws itself. */
export const Tick = () => (
  <svg className="tick" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" pathLength="1" /><path d="M9.5 16.5l4.5 4.5 9-10" pathLength="1" /></svg>
)

const HANDS = [
  'M4 26c6-16 12-20 13-14s-8 15-4 14 9-16 13-15-5 14 0 13 7-9 11-9-2 9 4 8 12-10 22-12',
  'M4 20c4-12 10-14 11-8S7 28 13 25s8-17 14-15-6 15 1 14 6-14 12-13-1 12 5 11 9-6 24-13',
  'M4 24c2-14 8-20 10-12s-4 14 2 13 4-20 10-18-2 18 4 18 6-10 11-9 1 8 7 7 9-5 20-9',
  'M5 14c8-6 16-4 11 4S6 27 14 26 26 8 31 9s-7 17 0 16 8-12 13-11-1 9 4 9 11-7 21-9',
]
/** A signature that writes itself. */
export const Scribble = ({ i = 0 }) => (
  <svg className="scribble" viewBox="0 0 72 34" aria-hidden="true"><path d={HANDS[i % HANDS.length]} pathLength="1" /></svg>
)

/** Floats the difference next to a number that has just changed. */
export function Drift({ value, show }) {
  const last = useRef(value)
  const [gone, setGone] = useState(null)
  useEffect(() => {
    const change = value - last.current
    last.current = value
    if (change) setGone({ change, key: performance.now() })
  }, [value])
  if (!gone) return null
  return <i key={gone.key} className="drift" data-up={gone.change > 0} aria-hidden="true">{gone.change > 0 ? '+' : '−'}{show(Math.abs(gone.change))}</i>
}

/** Runs past the names, then stops on the one that was drawn. */
export function Reel({ name, pool, i }) {
  const [turn, setTurn] = useState(() => (calm() ? -1 : 0))
  const spinning = turn >= 0
  useEffect(() => {
    if (!spinning) return
    const timer = setInterval(() => setTurn((n) => (n >= 5 + i * 5 ? -1 : n + 1)), 75)
    return () => clearInterval(timer)
  }, [spinning, i])
  return <li data-drawn={!spinning}><span key={turn}>{spinning ? pool[(turn + i * 2) % pool.length] : name}</span></li>
}

const two = (n) => String(n).padStart(2, '0')
/** The time that is left, running. @param now the chain's time when the order was read */
export function Clock({ now, deadline, span, stopped, children }) {
  const [passed, setPassed] = useState(0)
  useEffect(() => {
    setPassed(0)
    if (stopped) return
    const start = performance.now()
    const timer = setInterval(() => setPassed(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [now, stopped])
  const left = Math.max(0, deadline - now - passed)
  const days = Math.floor(left / 86400)
  return (
    <div className="clock" data-over={!left && !stopped} data-stopped={stopped}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="dial" cx="50" cy="50" r="43" />
        <circle className="left" cx="50" cy="50" r="43" pathLength="1" strokeDashoffset={1 - Math.min(1, left / span)} />
        {!stopped && left > 0 && <line className="hand" x1="50" y1="50" x2="50" y2="18" />}
      </svg>
      <div>
        <b role="timer">{stopped ? 'Stopped' : left ? `${days ? `${days}d ` : ''}${two(Math.floor(left / 3600) % 24)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}` : 'Time is up'}</b>
        <p>{children}</p>
      </div>
    </div>
  )
}

/** Money on its way: who pays, who receives, how much. */
export function Payments({ rows, show }) {
  return (
    <ul className="payments">
      {rows.map(({ from, to, amount }, i) => (
        <li key={`${from}${to}`} style={{ '--i': i }}>
          <span>{from}</span>
          <span className="pipe" aria-hidden="true"><i /><i /><i /></span>
          <span className="visually-hidden"> pays </span>
          <strong>{to}</strong>
          <b>{show(amount)}</b>
        </li>
      ))}
    </ul>
  )
}

const LIT = '.panel, .door, .listing, .shop li, .tricks li, .tickets li, .setup li, .van, button'
/** Light that follows the pointer over cards and buttons, and a ring where a button was pressed. */
export function followPointer() {
  if (calm()) return
  let lit = null, frame = 0
  addEventListener('pointermove', (e) => {
    if (frame || e.pointerType === 'touch') return
    frame = requestAnimationFrame(() => {
      frame = 0
      const next = e.target.closest?.(LIT) ?? null
      if (lit !== next) { lit?.style.removeProperty('--mx'); lit?.style.removeProperty('--my'); lit = next }
      if (!lit) return
      const r = lit.getBoundingClientRect()
      lit.style.setProperty('--mx', `${e.clientX - r.left}px`)
      lit.style.setProperty('--my', `${e.clientY - r.top}px`)
    })
  }, { passive: true })
  addEventListener('pointerdown', (e) => {
    const button = e.target.closest?.('button:not(.plain, .logo, :disabled)')
    const color = button?.classList.contains('go') ? '255 194 26' : '255 255 255'
    button?.animate([{ boxShadow: `0 0 0 0 rgb(${color} / .55)` }, { boxShadow: `0 0 0 16px rgb(${color} / 0)` }], { duration: 550, easing: 'ease-out' })
  }, { passive: true })
}
