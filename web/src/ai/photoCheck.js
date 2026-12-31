import { SIZE } from './compare.js'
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

/** Middle square of the photo as SIZE x SIZE RGB values. */
async function pixels(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  const canvas = new OffscreenCanvas(SIZE, SIZE)
  const g = canvas.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE)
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

/** Compares two photos on this device. Nothing is uploaded. */
export async function checkPhotos(before, after) {
  const [a, b] = await Promise.all([pixels(before), pixels(after)])
  return send({ before: a, after: b })
}
