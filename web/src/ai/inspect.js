// Turns two photos into a short, repeatable report. The network was trained by others on everyday
// objects. It is used only to describe small patches of a picture, so it needs no training here.
import * as tf from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-cpu'
import { loadLayersModel, model as subModel } from '@tensorflow/tfjs-layers'
import { keccak256 } from 'ethers'
import { CHANGED, SIZE, compare } from './compare.js'

const DIFFERENT = 0.7 // below this, a different item
const COMPARABLE = 0.92 // from here up, the same scene, so single spots can be judged
const MIN_CELLS = 2
const GRID = 40
const EDGE = 2 // photo borders are unreliable

/** @param files `{ topology, weights }`: parsed model.json and the bytes of weights.bin */
export async function createInspector({ topology, weights }) {
  await tf.setBackend('cpu') // slower than a graphics card, but every device gives the same numbers
  const full = await loadLayersModel({
    load: async () => ({ modelTopology: topology.modelTopology, weightSpecs: topology.weightSpecs, weightData: weights }),
  })
  const net = subModel({
    inputs: full.inputs,
    outputs: ['conv_pw_5_relu', 'conv_pw_13_relu'].map((name) => full.getLayer(name).output),
  })
  const modelId = keccak256(new Uint8Array(weights))

  async function features(pixels) {
    const input = tf.tensor(Float32Array.from(pixels, (v) => v / 127.5 - 1), [1, SIZE, SIZE, 3])
    const [patches, scene] = net.predict(input)
    const [, size, , depth] = patches.shape
    const cells = Float32Array.from(await patches.data())
    for (let i = 0; i < cells.length; i += depth) {
      let sum = 0
      for (let k = 0; k < depth; k++) sum += cells[i + k] ** 2
      const length = Math.sqrt(sum) || 1
      for (let k = 0; k < depth; k++) cells[i + k] /= length
    }
    const whole = new Float32Array(scene.shape[3])
    ;(await scene.data()).forEach((v, i) => { whole[i % whole.length] += v })
    tf.dispose([input, patches, scene])
    return { cells, size, depth, whole }
  }

  /** @param before,after RGB values of a SIZE x SIZE picture, row by row */
  return async function inspect(before, after) {
    const { similarity, move, change } = await compare(before, after, features)
    const spots = similarity >= COMPARABLE && move.support >= 0.4 ? findSpots(change) : []
    const finding =
      similarity < DIFFERENT ? 'different'
      : similarity < COMPARABLE || move.support < 0.4 ? 'unclear'
      : spots.length ? 'changed' : 'same'
    return { model: modelId, similarity: Math.round(similarity * 100) / 100, finding, spots }
  }
}

/** Groups neighbouring changed cells into boxes, in percent of the picture, strongest first. */
export function findSpots(change) {
  const seen = new Uint8Array(change.length)
  const hot = (x, y) => x >= EDGE && y >= EDGE && x < GRID - EDGE && y < GRID - EDGE && change[y * GRID + x] > CHANGED
  const spots = []
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (seen[y * GRID + x] || !hot(x, y)) continue
      const stack = [[x, y]]
      seen[y * GRID + x] = 1
      let cells = 0, x0 = x, x1 = x, y0 = y, y1 = y
      while (stack.length) {
        const [cx, cy] = stack.pop()
        cells++
        x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy)
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = cx + dx, ny = cy + dy
            if (!hot(nx, ny) || seen[ny * GRID + nx]) continue
            seen[ny * GRID + nx] = 1
            stack.push([nx, ny])
          }
        }
      }
      if (cells >= MIN_CELLS) {
        const pct = (n) => (n / GRID) * 100
        spots.push({ cells, x: pct(x0), y: pct(y0), w: pct(x1 - x0 + 1), h: pct(y1 - y0 + 1) })
      }
    }
  }
  return spots.sort((a, b) => b.cells - a.cells).slice(0, 3).map(({ cells, ...box }) => box)
}
