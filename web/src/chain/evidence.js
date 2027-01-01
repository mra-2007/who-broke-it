// Photos and notes stay in this browser unless the person saves a case file. The chain gets one salted fingerprint, which later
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

const hashOf = (text) => keccak256(toUtf8Bytes(text ?? ''))

export function fingerprint({ salt, photo, note, check, live, serial }) {
  const parts = [salt, hashOf(photo), hashOf(note), hashOf(check ? JSON.stringify(check) : '')]
  if (live || serial) parts.push(hashOf(JSON.stringify([live ?? '', serial ?? ''])))
  return keccak256(concat(parts))
}

/**
 * Saves the evidence locally and returns the hash to sign. The salt stops anyone guessing notes.
 * @param check the AI photo report, if one was made: `{ before, report }`, where `before` is the hash
 *        of the evidence that holds the earlier photo
 * @param live the text of the live code in the photo, if it has one
 * @param serial the serial number of the item, if somebody read it
 */
export function saveEvidence({ photo = '', note = '', check = null, live = '', serial = '' }) {
  return importEvidence([{ salt: hexlify(randomBytes(32)), photo, note, check, ...(live && { live }), ...(serial && { serial }) }])[0]
}

/** Stores items under their own fingerprints, newest last, and returns those fingerprints. */
export function importEvidence(items) {
  const hashes = items.map(fingerprint)
  let all = Object.entries({ ...load(), ...Object.fromEntries(items.map((item, i) => [hashes[i], item])) })
  while (all.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all)))
      break
    } catch {
      // Storage is full: forget the oldest half. If it is blocked, this ends with nothing saved,
      // and the hash is still valid.
      all = all.slice(Math.ceil(all.length / 2))
    }
  }
  return hashes
}

/** Every photo kept on this device, newest first. */
export const keptPhotos = (limit = 40) =>
  [...new Set(Object.values(load()).map((item) => item.photo).filter(Boolean))].reverse().slice(0, limit)

/** Returns the local copy, with `matches` telling whether it still fits the on-chain hash. */
export function readEvidence(hash) {
  const item = load()[hash]
  return item ? { ...item, matches: fingerprint(item) === hash } : null
}

/** Shrinks a photo so that it fits in browser storage. A photo with a code in it needs more detail. */
export async function shrinkPhoto(file, side = 480) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.75)
}
