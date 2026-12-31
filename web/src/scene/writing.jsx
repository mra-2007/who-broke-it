import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { lightUp } from './light.js'

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Text of which only the first `n` letters are visible yet. The rest keeps its place, and is still read aloud. */
export const Typed = ({ text, n }) => (n >= text.length ? text : <>{text.slice(0, n)}<span className="unwritten"><i className="caret" aria-hidden="true" />{text.slice(n)}</span></>)

/** Counts up to `length` in `time` ms. Returns a function that stops it. */
function type(length, time, set) {
  const start = performance.now()
  let frame = requestAnimationFrame(function step(now) {
    const n = Math.ceil(Math.min(1, Math.max(0, (now - start) / time)) * length)
    set(n)
    if (n < length) frame = requestAnimationFrame(step)
  })
  return () => cancelAnimationFrame(frame)
}

const written = new Set() // headings that were already shown since the page was loaded

/** A heading that is written when it first scrolls into view. Its section rises with it. */
export function WrittenHeading({ children: text }) {
  const el = useRef(null)
  const [n, setN] = useState(() => (calm() || written.has(text) ? text.length : 0))
  useLayoutEffect(() => {
    if (n >= text.length) return
    const section = el.current.closest('section')
    section.dataset.waiting = ''
    let stop = () => {}
    const watcher = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      watcher.disconnect()
      written.add(text)
      delete section.dataset.waiting
      section.dataset.arrived = ''
      stop = type(text.length, Math.min(700, text.length * 26), setN)
    }, { rootMargin: '0px 0px -12% 0px' })
    watcher.observe(el.current)
    return () => { watcher.disconnect(); stop(); delete section.dataset.waiting }
  }, [text]) // eslint-disable-line
  return <h2 ref={el}><Typed text={text} n={n} /></h2>
}

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const SKIP = ['pointerdown', 'keydown', 'wheel', 'touchmove']

/**
 * The opening: light gathers into the headline, the text is typed, and the menu fades in. Any click, key
 * or scroll finishes it at once. The page is real from the start, so every button works while it plays.
 * @returns how many letters of `text` are written so far
 */
export function useOpening({ hero, canvas, text, play, onOpened }) {
  const [n, setN] = useState(() => (play && !calm() ? 0 : Infinity))

  // Before the first paint, so that the finished page does not flash.
  useLayoutEffect(() => {
    if (!play || calm()) return
    const page = document.documentElement
    page.dataset.opening = ''
    return () => { delete page.dataset.opening }
  }, [play])

  useEffect(() => {
    if (!play || calm()) return
    const page = document.documentElement
    let live = true, light = null, stop = () => {}
    const finish = () => {
      if (!live) return
      live = false
      stop()
      light?.stop()
      setN(Infinity)
      delete page.dataset.opening
      for (const e of SKIP) removeEventListener(e, finish)
    }
    for (const e of SKIP) addEventListener(e, finish, { passive: true })
    const run = async () => {
      onOpened()
      await Promise.all([wait(350), Promise.race([document.fonts.load('600 90px "Archivo Variable"'), wait(900)])])
      if (!live) return
      light = lightUp(canvas.current, hero.current.querySelector('h1'))
      await light.done
      if (!live) return
      page.dataset.opening = 'headline'
      stop = type(text.length, 1100, setN)
      await wait(800)
      if (!live) return
      page.dataset.opening = 'menu'
      await wait(700)
      if (live) { live = false; setN(Infinity); delete page.dataset.opening; for (const e of SKIP) removeEventListener(e, finish) }
    }
    run().catch(finish)
    return finish
  }, [play]) // eslint-disable-line
  return n
}
