import { useEffect, useRef, useState } from 'react'

/** Mounts the 3D belt. Three.js loads only when a belt is shown, and the page works without it. */
export function Belt({ names, flat = false, at = 0, bad = [], mode = 'whole', className }) {
  const canvas = useRef(null)
  const belt = useRef(null)
  const latest = useRef(null)
  latest.current = { at, bad, mode }
  const [failed, setFailed] = useState(false)
  const id = names.join('|')

  useEffect(() => {
    let live = true
    Promise.all([import('./belt.js'), document.fonts.load('800 92px "Big Shoulders Display Variable"')]).then(([{ createBelt }]) => {
      if (!live) return
      belt.current = createBelt(canvas.current, { names, flat })
      // Start from a whole parcel, so that a break that has already happened is still seen.
      belt.current.set({ ...latest.current, mode: 'whole' })
      belt.current.set(latest.current)
    }).catch(() => live && setFailed(true))
    return () => { live = false; belt.current?.dispose(); belt.current = null }
  }, [id, flat]) // eslint-disable-line

  const badKey = bad.join()
  useEffect(() => { belt.current?.set({ at, bad, mode }) }, [at, badKey, mode]) // eslint-disable-line
  if (failed) return null
  return <canvas ref={canvas} className={className} aria-hidden="true" />
}
