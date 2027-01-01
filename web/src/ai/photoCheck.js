import { SIZE } from './compare.js'
import { findCode } from '../liveCode.js'
import { photoProblem, samePhoto, thumb } from './photo-rules.js'

let worker
let nextId = 0
const waiting = new Map()

function send(message) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      const job = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) job?.reject(new Error(data.error))
      else job?.resolve(data.report)
    }
    worker.onerror = () => {
      waiting.forEach((job) => job.reject(new Error('The photo check could not start.')))
      waiting.clear()
      worker = undefined
    }
  }
  return new Promise((resolve, reject) => {
    const id = nextId++
    waiting.set(id, { resolve, reject })
    worker.postMessage({ id, base: document.baseURI, ...message })
  })
}

async function open(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

const WITH_CODE = 600 // photos with a live code are kept larger than this, and others are smaller

/** The live code in a photo, if there is one: `{ text, box }`. */
export async function readCode(url) {
  const image = await open(url)
  const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight)
  const g = canvas.getContext('2d')
  g.drawImage(image, 0, 0)
  return findCode(g.getImageData(0, 0, canvas.width, canvas.height))
}

/** Where a live code is in the middle square of the photo, a little larger than the code itself. */
async function codeArea(url) {
  const { naturalWidth: w, naturalHeight: h } = await open(url)
  const code = Math.max(w, h) > WITH_CODE ? await readCode(url) : null
  if (!code) return null
  const side = Math.min(w, h), [x0, y0, x1, y1] = code.box, pad = 0.22 * (x1 - x0) * w
  const inX = (x) => (x - (w - side) / 2) / side, inY = (y) => (y - (h - side) / 2) / side
  return [inX(x0 * w - pad), inY(y0 * h - pad), inX(x1 * w + pad), inY(y1 * h + pad)]
}

/** Middle square of the photo as SIZE x SIZE RGB values. Every area in `hide` is painted over. */
async function pixels(url, hide = []) {
  const image = await open(url)
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  const canvas = new OffscreenCanvas(SIZE, SIZE)
  const g = canvas.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE)
  g.fillStyle = '#808080'
  for (const [x0, y0, x1, y1] of hide) g.fillRect(x0 * SIZE, y0 * SIZE, (x1 - x0) * SIZE, (y1 - y0) * SIZE)
  const { data } = g.getImageData(0, 0, SIZE, SIZE)
  const rgb = new Float32Array(SIZE * SIZE * 3)
  for (let i = 0, j = 0; i < data.length; i += 4) { rgb[j++] = data[i]; rgb[j++] = data[i + 1]; rgb[j++] = data[i + 2] }
  return rgb
}

/** What is wrong with a new photo before anybody signs with it: 'dark', 'blurred', 'reused' or null. */
export async function photoWarning(url, usedBefore = []) {
  const mine = await pixels(url)
  const problem = photoProblem(mine)
  if (problem) return problem
  const look = thumb(mine)
  for (const used of usedBefore) if (samePhoto(look, thumb(await pixels(used)))) return 'reused'
  return null
}

/** Compares two photos on this device. Nothing is uploaded. A live code in either photo is left out of both. */
export async function checkPhotos(before, after) {
  const hide = (await Promise.all([before, after].map(codeArea))).filter(Boolean)
  const [a, b] = await Promise.all([pixels(before, hide), pixels(after, hide)])
  return send({ before: a, after: b })
}
