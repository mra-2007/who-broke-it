// Pure image comparison on top of neural features. No browser or TensorFlow types in here, so the
// same code runs in the app and in the tests.

export const SIZE = 320
const GRID = 40 // one cell is 8 pixels
const SEARCH = 6 // how far, in cells, a re-taken photo may have shifted
export const CHANGED = 0.17 // above this, a cell looks different from anything near it

export function cosine(a, b) {
  let dot = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i] }
  return dot / (Math.sqrt(aa * bb) || 1)
}

/** For each cell of `b`, the closest cell of `a` nearby. */
function match(a, b, radius) {
  const { size: n, depth: c } = a
  const out = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * c
      let best = -2, second = -2, bx = x, by = y
      for (let v = Math.max(0, y - radius); v <= Math.min(n - 1, y + radius); v++) {
        for (let u = Math.max(0, x - radius); u <= Math.min(n - 1, x + radius); u++) {
          const j = (v * n + u) * c
          let s = 0
          for (let k = 0; k < c; k++) s += b.cells[i + k] * a.cells[j + k]
          if (s > best) {
            if (Math.abs(u - bx) + Math.abs(v - by) > 2) second = best
            best = s; bx = u; by = v
          } else if (s > second && Math.abs(u - bx) + Math.abs(v - by) > 2) second = s
        }
      }
      out.push({ x, y, u: bx, v: by, score: best, margin: best - second })
    }
  }
  return out
}

/** Best shift, turn and zoom that maps `after` cells onto `before` cells, ignoring outliers. */
function align(pairs) {
  const good = [...pairs].sort((p, q) => q.margin - p.margin).slice(0, 220)
  const fit = (set) => {
    let mx = 0, my = 0, mu = 0, mv = 0
    for (const p of set) { mx += p.x; my += p.y; mu += p.u; mv += p.v }
    const n = set.length
    mx /= n; my /= n; mu /= n; mv /= n
    let a = 0, b = 0, d = 0
    for (const p of set) {
      const x = p.x - mx, y = p.y - my, u = p.u - mu, v = p.v - mv
      a += x * u + y * v; b += x * v - y * u; d += x * x + y * y
    }
    a /= d || 1; b /= d || 1
    return { a, b, tx: mu - a * mx + b * my, ty: mv - b * mx - a * my }
  }
  const error = (m, p) => Math.hypot(m.a * p.x - m.b * p.y + m.tx - p.u, m.b * p.x + m.a * p.y + m.ty - p.v)
  // Fixed pseudo-random order: the same photos must always give the same report.
  let state = 7
  const next = (n) => { state = (state * 1103515245 + 12345) % 2147483648; return state % n }
  let best = { a: 1, b: 0, tx: 0, ty: 0 }, count = good.filter((p) => error(best, p) < 1).length
  for (let t = 0; t < 400; t++) {
    const p = good[next(good.length)], q = good[next(good.length)]
    if (Math.hypot(p.x - q.x, p.y - q.y) < 10) continue
    const m = fit([p, q])
    const zoom = Math.hypot(m.a, m.b)
    if (zoom < 0.75 || zoom > 1.33) continue
    const inliers = good.filter((g) => error(m, g) < 1).length
    if (inliers > count) { best = m; count = inliers }
  }
  for (let i = 0; i < 4; i++) {
    const inliers = good.filter((g) => error(best, g) < 1)
    if (inliers.length < 12) break
    best = fit(inliers)
  }
  return { ...best, support: count / good.length }
}

/** Redraws `before` in the position of `after`, using bilinear sampling. */
function warp(pixels, m) {
  const out = new Float32Array(SIZE * SIZE * 3)
  const inside = new Uint8Array(SIZE * SIZE)
  const cell = SIZE / GRID
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const cx = (x + 0.5) / cell - 0.5, cy = (y + 0.5) / cell - 0.5
      const u = (m.a * cx - m.b * cy + m.tx + 0.5) * cell - 0.5
      const v = (m.b * cx + m.a * cy + m.ty + 0.5) * cell - 0.5
      const u0 = Math.floor(u), v0 = Math.floor(v)
      if (u0 < 0 || v0 < 0 || u0 >= SIZE - 1 || v0 >= SIZE - 1) continue
      inside[y * SIZE + x] = 1
      const fu = u - u0, fv = v - v0
      for (let k = 0; k < 3; k++) {
        const at = (dx, dy) => pixels[((v0 + dy) * SIZE + u0 + dx) * 3 + k]
        out[(y * SIZE + x) * 3 + k] =
          (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv
      }
    }
  }
  return { pixels: out, inside }
}

/**
 * @param features async (pixels) => { cells, size, depth, whole }, with unit-length cells
 * @returns similarity of the whole picture, and a map of how much each cell changed
 */
export async function compare(before, after, features) {
  const [a, b] = [await features(before), await features(after)]
  const similarity = cosine(a.whole, b.whole)
  const move = align(match(a, b, SEARCH))
  const warped = warp(before, move)
  // Outside the overlap there is nothing to compare, so both sides show the same thing there.
  const masked = Float32Array.from(after)
  for (let i = 0; i < warped.inside.length; i++) {
    if (!warped.inside[i]) for (let k = 0; k < 3; k++) warped.pixels[i * 3 + k] = masked[i * 3 + k]
  }
  const w = await features(warped.pixels)
  const change = new Float32Array(GRID * GRID)
  for (const p of match(w, b, 1)) change[p.y * GRID + p.x] = 1 - p.score
  return { similarity, move, change }
}
