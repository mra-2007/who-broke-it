// Photos and notes never leave this browser. The chain gets one salted fingerprint, which later
// proves that a photo shown to the jury is the one both sides signed for.
import { concat, hexlify, keccak256, randomBytes, toUtf8Bytes } from 'ethers'

const KEY = 'wbi.evidence'
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {}
  } catch {
    return {}
  }
}

export function fingerprint({ salt, photo, note }) {
  return keccak256(concat([salt, keccak256(toUtf8Bytes(photo ?? '')), keccak256(toUtf8Bytes(note ?? ''))]))
}

/** Saves the evidence locally and returns the hash to sign. The salt stops anyone guessing notes. */
export function saveEvidence({ photo = '', note = '' }) {
  const item = { salt: hexlify(randomBytes(32)), photo, note }
  const hash = fingerprint(item)
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...load(), [hash]: item }))
  } catch {
    // Storage full or blocked: the hash is still valid, only the local copy is missing.
  }
  return hash
}

/** Returns the local copy, with `matches` telling whether it still fits the on-chain hash. */
export function readEvidence(hash) {
  const item = load()[hash]
  return item ? { ...item, matches: fingerprint(item) === hash } : null
}

/** Shrinks a photo so that it fits in browser storage. */
export async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.75)
}
