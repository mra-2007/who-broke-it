import { useEffect, useRef, useState } from 'react'

/** Counts the seconds while something runs. */
export function useSeconds(on) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    setSeconds(0)
    if (!on) return
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [on])
  return seconds
}
const spent = (s) => (s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`)

export const OPENING = [
  ['Preparing the demo accounts', 'Check the accounts'],
  ['Sending test ETH to the demo accounts', 'Send them test ETH'],
  ['Posting bonds', 'Lock the deposits'],
  ['Listing the item', 'The seller lists the item'],
  ['Paying into escrow', 'The buyer pays into the contract'],
]

/** Opening an order on the testnet takes several blocks, so this shows where it is and that it still moves. */
export function Opening({ at }) {
  const seconds = useSeconds(true)
  const box = useRef(null)
  useEffect(() => { box.current?.focus() }, [])
  const now = Math.max(0, OPENING.findIndex(([label]) => label === at))
  return (
    <div className="opening" role="dialog" aria-modal="true" aria-label="Opening your order" tabIndex="-1" ref={box}>
      <div className="panel">
        <h2>Opening your order</h2>
        <ol>{OPENING.map(([label, text], i) => <li key={label} data-state={i < now ? 'done' : i === now ? 'now' : 'next'}>{text}</li>)}</ol>
        <p role="status">Step {now + 1} of {OPENING.length}</p>
        <p><b>{spent(seconds)}</b> so far. It usually takes 1 to 3 minutes, because Sepolia adds a block every 12 seconds.</p>
        <p>{seconds > 240 ? 'This is slower than usual. Give it another minute. If it still does not move, refresh the page. Your deposits are safe.' : 'Keep this page open, and do not refresh. The order opens by itself.'}</p>
      </div>
    </div>
  )
}

const jump = (selector) => {
  const el = document.querySelector(selector)
  if (!el) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: el.offsetHeight > innerHeight * 0.8 ? 'start' : 'center', behavior: calm ? 'auto' : 'smooth' })
}

/** Always in view on a case: which step this is, what to press, and when it is over. */
export function NextBar({ at, of, label, busy, live, finished, again }) {
  const seconds = useSeconds(Boolean(busy))
  const [seen, setSeen] = useState(true)
  const key = `${at}${label}${finished}`
  useEffect(() => {
    const target = document.querySelector(finished ? '.outcome h2' : '.desk .go')
    if (!target) return setSeen(true)
    const watcher = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '-70px 0px -90px' })
    watcher.observe(target)
    return () => watcher.disconnect()
  }, [key, finished, busy])
  // After a step is done, the next one comes into view.
  const first = useRef(key)
  useEffect(() => {
    if (first.current === key) return
    first.current = key
    jump(finished ? '.outcome' : '.desk')
  }, [key, finished])
  return (
    <div className="next-bar" data-finished={Boolean(finished)}>
      <div role="status">
        {busy ? <p><b>{busy}…</b> {live ? `Waiting for Sepolia, ${seconds} s. Usually 10 to 40 seconds. Do not refresh.` : ''}</p>
          : finished ? <p><b>This order is finished.</b> {finished}</p>
            : <p><b>{of ? `Step ${at} of ${of}.` : 'Next.'}</b> {label}</p>}
      </div>
      {!busy && (finished
        ? <div className="row">{!seen && <button className="plain" onClick={() => jump('.outcome')}>See who pays</button>}<button className="go" onClick={again}>Run another case</button></div>
        : !seen && <button className="go" onClick={() => jump('.desk .go')}>Show me the button</button>)}
      {of > 0 && !finished && <i style={{ width: `${((at - 1) / of) * 100}%` }} />}
    </div>
  )
}
