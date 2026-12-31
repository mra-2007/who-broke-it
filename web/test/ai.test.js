// The photo check on the sample photos, with the same model files the app serves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import jpeg from 'jpeg-js'
import { createInspector } from '../src/ai/inspect.js'
import { agrees } from '../src/ai/inspect-rules.js'
import { SIZE } from '../src/ai/compare.js'

const file = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url))
const bytes = file('ai/weights.bin')
const inspect = await createInspector({
  topology: JSON.parse(file('ai/model.json')),
  weights: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
})

/** Reads a square sample. `move` and `light` imitate taking the photo again. */
function photo(name, { move = 0, light = 1 } = {}) {
  const { width, data } = jpeg.decode(file(`samples/${name}`), { useTArray: true })
  const out = new Float32Array(SIZE * SIZE * 3)
  const step = (width - 2 * Math.abs(move)) / SIZE
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = Math.floor(x * step + Math.abs(move) + move), v = Math.floor(y * step + Math.abs(move))
      for (let k = 0; k < 3; k++) out[(y * SIZE + x) * 3 + k] = Math.min(255, data[(v * width + u) * 4 + k] * light)
    }
  }
  return out
}
const cup = photo('cup.jpg')

test('the same item photographed again shows no change', async () => {
  assert.equal((await inspect(cup, photo('cup.jpg', { move: 8, light: 0.85 }))).finding, 'same')
})

test('a crack is found, and marked in the right place', async () => {
  const r = await inspect(cup, photo('cup-cracked.jpg'))
  assert.equal(r.finding, 'changed')
  assert.ok(r.spots.some((s) => s.x + s.w > 60 && s.y + s.h > 50), JSON.stringify(r.spots))
})

test('a brick is a different item, and a second run agrees', async () => {
  const r = await inspect(cup, photo('brick.jpg'))
  assert.equal(r.finding, 'different')
  assert.ok(agrees(r, await inspect(cup, photo('brick.jpg'))))
})
