import { useEffect, useRef, useState } from 'react'

/**
 * Mounts the 3D scene. Three.js loads only when a scene is shown, and the page works without it.
 * @param lightsUp starts in the dark, so that the lights come on gate by gate
 */
export function Film({ names, at = 0, bad = [], mode = 'whole', shot = 'page', shift = 0.17, lightsUp = false, className }) {
  const canvas = useRef(null)
  const film = useRef(null)
  const latest = useRef(null)
  latest.current = { at, bad, mode, shot, shift }
  const [state, setState] = useState('loading')
  const id = names.join('|')

  useEffect(() => {
    let live = true
    Promise.all([import('./film.js'), document.fonts.load('600 50px "Archivo Variable"')]).then(([{ createFilm }]) => {
      if (!live) return
      film.current = createFilm(canvas.current, { names })
      // Start from a whole parcel, so that a break that has already happened is still seen.
      film.current.set({ ...latest.current, mode: 'whole' })
      film.current.set(latest.current)
      if (!lightsUp) film.current.lit()
      setState('ready')
    }).catch(() => live && setState('failed'))
    return () => { live = false; film.current?.dispose(); film.current = null }
  }, [id]) // eslint-disable-line

  const badKey = bad.join()
  useEffect(() => { film.current?.set({ at, bad, mode, shot, shift }) }, [at, badKey, mode, shot, shift]) // eslint-disable-line
  if (state === 'failed') return null
  return <canvas ref={canvas} className={className} data-ready={state === 'ready'} aria-hidden="true" />
}
