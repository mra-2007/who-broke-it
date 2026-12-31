// The photo check on the sample photos, with the same model files the app serves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import jpeg from 'jpeg-js'
import { createInspector } from '../src/ai/inspect.js'
import { agrees } from '../src/ai/inspect-rules.js'
import { SIZE } from '../src/ai/compare.js'
import { photoProblem, samePhoto, thumb } from '../src/ai/photo-rules.js'
import { photosOf, trace } from '../src/ai/trace.js'
import { PARTY as P } from '../src/domain.js'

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

/** Averages every pixel with its neighbours, `times` over. */
function blur(rgb, times) {
  let a = rgb
  for (let t = 0; t < times; t++) {
    const b = a.slice()
    for (let y = 1; y < SIZE - 1; y++) for (let x = 1; x < SIZE - 1; x++) for (let k = 0; k < 3; k++) {
      let sum = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += a[((y + j) * SIZE + x + i) * 3 + k]
      b[(y * SIZE + x) * 3 + k] = sum / 9
    }
    a = b
  }
  return a
}

test('blurred, dark and reused photos are caught before anybody signs', () => {
  for (const name of ['cup.jpg', 'cup-door.jpg', 'cup-return.jpg', 'cup-cracked.jpg', 'brick.jpg']) {
    assert.equal(photoProblem(photo(name)), null, name)
    assert.equal(photoProblem(blur(photo(name), 6)), 'blurred', name)
  }
  assert.equal(photoProblem(photo('cup.jpg', { light: 0.15 })), 'dark')
  assert.ok(samePhoto(thumb(cup), thumb(photo('cup.jpg', { light: 1.005 }))))
  for (const name of ['cup-door.jpg', 'cup-return.jpg', 'cup-cracked.jpg']) assert.ok(!samePhoto(thumb(cup), thumb(photo(name))), name)
})

test('the detective finds the step where the damage first shows, and who had it', async () => {
  const compare = (a, b) => inspect(photo(a), photo(b))
  const handed = (leg, p) => ({ name: 'HandedOver', args: { leg, scan: { evidence: p } } })
  const read = (p) => (p ? { photo: p } : null)
  const history = [handed(0, 'cup.jpg'), handed(1, null), handed(2, 'cup-door.jpg'), handed(3, 'cup-return.jpg'), handed(4, null)]

  const report = { name: 'DisputeOpened', args: { evidence: 'cup-cracked.jpg' } }
  const steps = photosOf({ history: [...history, report] }, read)
  assert.deepEqual(steps.map((s) => s.leg), [0, 2, 3, 5])
  const found = await trace(steps, compare)
  assert.deepEqual([found.broke, found.clean, found.holders.sort()], [3, 2, [P.Warehouse, P.Courier].sort()])

  assert.equal((await trace(photosOf({ history }, read), compare)).broke, null)
  const swapped = await trace(photosOf({ history: [...history.slice(0, 3), handed(3, 'brick.jpg')] }, read), compare)
  assert.deepEqual(swapped.holders, [P.Buyer])
})
