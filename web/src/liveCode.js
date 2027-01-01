// A code that did not exist until a moment ago. It holds the order, the step and the hash of the
// newest block. A photo that shows it was taken after that block, and the block that records the
// handover gives the latest possible time. It does not stop somebody who edits the code into a picture.
import qrcode from 'qrcode-generator'

export const MAX_AGE = 30 * 60 // seconds

/** Capitals and digits only, which keeps the QR code small. */
export const codeText = ({ address, orderId, leg, block }) =>
  ['WBI1', address.slice(2, 10), orderId, leg, block.number, block.hash.slice(2, 18)].join(':').toUpperCase()

export function parseCode(text) {
  const m = /^WBI1:([0-9A-F]{8}):(\d{1,12}):(\d):(\d{1,12}):([0-9A-F]{16})$/.exec(text ?? '')
  return m && { contract: m[1], orderId: Number(m[2]), leg: Number(m[3]), block: Number(m[4]), hash: m[5] }
}

/**
 * Checks a code against the chain.
 * @returns `{ problem }`, or `{ block, time }` of the block it was made from. Problems: 'none' (no
 *          code), 'other' (made for another order or step), 'fake' (no such block), 'old'
 */
export async function checkCode(provider, { text, address, orderId, leg, now = null }) {
  const code = parseCode(text)
  if (!code) return { problem: 'none' }
  if (code.contract !== address.slice(2, 10).toUpperCase() || code.orderId !== Number(orderId) || code.leg !== Number(leg)) return { problem: 'other' }
  const block = await provider.getBlock(code.block)
  if (block?.hash.slice(2, 18).toUpperCase() !== code.hash) return { problem: 'fake' }
  if (now !== null && now - block.timestamp > MAX_AGE) return { problem: 'old' }
  return { block: block.number, time: block.timestamp }
}

/** The black squares of a QR code: its width, and a path for an SVG or a canvas. */
export function drawCode(text, level = 'M') {
  const qr = qrcode(0, level)
  qr.addData(text, /^[0-9A-Z $%*+\-./:]+$/.test(text) ? 'Alphanumeric' : 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  let path = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
  return { n, path }
}

/**
 * Looks for a live code in a picture.
 * @param image `{ data, width, height }` with RGBA bytes
 * @returns `{ text, box }` or null. `box` is where the code is, as shares of the width and height
 */
export async function findCode({ data, width, height }) {
  const jsQR = (await import('jsqr')).default
  const found = (jsQR.default ?? jsQR)(data, width, height)
  if (!parseCode(found?.data)) return null
  const at = ['topLeftCorner', 'topRightCorner', 'bottomLeftCorner', 'bottomRightCorner'].map((c) => found.location[c])
  const xs = at.map((p) => p.x / width), ys = at.map((p) => p.y / height)
  return { text: found.data, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
}

/** Serial numbers are compared without spaces, dashes or small letters. */
export const plainSerial = (text) => (text ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
