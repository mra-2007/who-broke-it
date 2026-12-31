// Quick tests on the photo itself, before anybody signs with it. They only warn.
// Pictures are SIZE x SIZE RGB values, row by row.
import { SIZE } from './compare.js'

const BLURRED = 30 // the sharp sample photos score above 300, and below 21 once they are blurred
const DARK = 35
const SMALL = 32

const grey = (rgb) => Float32Array.from({ length: rgb.length / 3 }, (_, i) => 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2])

/** How much fine detail there is: the spread of the picture's second differences. */
export function sharpness(rgb) {
  const g = grey(rgb)
  let sum = 0, squares = 0, n = 0
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const i = y * SIZE + x
      const v = g[i - 1] + g[i + 1] + g[i - SIZE] + g[i + SIZE] - 4 * g[i]
      sum += v; squares += v * v; n++
    }
  }
  return squares / n - (sum / n) ** 2
}

/** Returns 'dark', 'blurred' or null. */
export function photoProblem(rgb) {
  const g = grey(rgb)
  if (g.reduce((a, b) => a + b, 0) / g.length < DARK) return 'dark'
  return sharpness(rgb) < BLURRED ? 'blurred' : null
}

/** A tiny grey copy, to recognise the same file again after it was shrunk or saved once more. */
export function thumb(rgb) {
  const g = grey(rgb), step = SIZE / SMALL
  return Float32Array.from({ length: SMALL * SMALL }, (_, i) => {
    const x0 = (i % SMALL) * step, y0 = Math.floor(i / SMALL) * step
    let sum = 0
    for (let y = 0; y < step; y++) for (let x = 0; x < step; x++) sum += g[(y0 + y) * SIZE + x0 + x]
    return sum / step ** 2
  })
}

/** Whether two pictures are the same shot. A second photo of the same item is never this close. */
export const samePhoto = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length < 1.5
