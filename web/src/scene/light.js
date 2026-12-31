// Specks of light that fly together and form a headline, for the opening of the front page.
const TINTS = ['#ffffff', '#ffe3b8', '#ffc46b']
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const clamp = (t) => Math.min(1, Math.max(0, t))

/** A soft dot, drawn once per tint. Copying a picture is far cheaper than drawing light. */
function dot(color) {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  r.addColorStop(0, color); r.addColorStop(0.3, color); r.addColorStop(1, 'transparent')
  g.fillStyle = r
  g.fillRect(0, 0, 32, 32)
  return c
}

/** Points inside the letters of an element, in the coordinates of `box`. */
function pointsOf(element, box, count) {
  const style = getComputedStyle(element)
  const c = document.createElement('canvas')
  c.width = Math.ceil(box.width)
  c.height = Math.ceil(box.height)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  const rise = g.measureText('H').fontBoundingBoxAscent
  const range = document.createRange()
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let i = 0; i < node.length; i++) {
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const r = range.getBoundingClientRect()
      if (r.width) g.fillText(node.data[i], r.left - box.left, r.top - box.top + rise)
    }
  }
  const { data } = g.getImageData(0, 0, c.width, c.height)
  const all = []
  for (let y = 0; y < c.height; y += 3) for (let x = 0; x < c.width; x += 3) if (data[(y * c.width + x) * 4 + 3] > 128) all.push([x, y])
  if (!all.length) return []
  return Array.from({ length: Math.min(count, all.length) }, () => all[Math.floor(Math.random() * all.length)])
}

/** Plays once. `done` resolves when the specks have reached the letters of `element`. */
export function lightUp(canvas, element, time = 1500) {
  const g = canvas.getContext('2d')
  const box = canvas.getBoundingClientRect()
  const scale = Math.min(devicePixelRatio, 2)
  canvas.width = box.width * scale
  canvas.height = box.height * scale
  g.setTransform(scale, 0, 0, scale, 0, 0)
  g.globalCompositeOperation = 'lighter'
  const dots = TINTS.map(dot)
  const start = performance.now()
  const small = box.width < 700
  const specks = pointsOf(element, box, small ? 1100 : 2600).map(([x, y]) => {
    const angle = Math.random() * Math.PI * 2, far = (0.25 + Math.random() * 0.75) * box.width * 0.6
    const wait = (x / box.width) * 0.3 * time + Math.random() * 0.15 * time // from left to right, like writing
    return { x, y, fromX: x + Math.cos(angle) * far, fromY: y + Math.sin(angle) * far * 0.5, wait, time: time - wait, size: 2.2 + Math.random() * 3, dot: dots[Math.floor(Math.random() * 3)] }
  })
  let frame = 0, finish
  const done = new Promise((ok) => { finish = ok })
  const fade = 700
  const tick = (now) => {
    const passed = now - start
    g.clearRect(0, 0, box.width, box.height)
    const gone = clamp((passed - time) / fade)
    for (const s of specks) {
      const t = ease(clamp((passed - s.wait) / s.time))
      if (passed < s.wait * 0.4) continue
      const size = s.size * (1 + (1 - t) * 1.5) * (1 + gone)
      g.globalAlpha = (0.15 + 0.85 * t) * (1 - gone)
      g.drawImage(s.dot, s.fromX + (s.x - s.fromX) * t - size / 2, s.fromY + (s.y - s.fromY) * t - size / 2, size, size)
    }
    if (passed >= time) finish()
    if (gone < 1) frame = requestAnimationFrame(tick)
    else g.clearRect(0, 0, box.width, box.height)
  }
  frame = requestAnimationFrame(tick)
  return { done, stop() { cancelAnimationFrame(frame); g.clearRect(0, 0, box.width, box.height); finish() } }
}
