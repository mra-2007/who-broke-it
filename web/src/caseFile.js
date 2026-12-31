// A case file carries the private evidence of one order to another device, for example a juror's.
// The file itself is not trusted: only items whose fingerprint is on the chain are accepted.
import { fingerprint, importEvidence, readEvidence } from './chain/evidence.js'

const KIND = 'who-broke-it/case-file'

/** Every evidence fingerprint that this order has on the chain. */
export function evidenceHashes(order) {
  return order.history.flatMap((e) =>
    e.name === 'HandedOver' ? [e.args.scan.evidence] : e.name === 'DisputeOpened' ? [e.args.evidence] : [])
}

export function buildCaseFile(order) {
  const items = evidenceHashes(order).map(readEvidence).filter(Boolean).map(({ matches, ...item }) => item)
  return { kind: KIND, orderId: order.id, items }
}

/** @returns which items of the file belong to this order. Throws if the file is something else. */
export function checkCaseFile(text, order) {
  let file
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error('This is not a case file.')
  }
  if (file?.kind !== KIND || !Array.isArray(file.items)) throw new Error('This is not a case file.')
  const onChain = new Set(evidenceHashes(order))
  const good = file.items.filter((item) => {
    try {
      return onChain.has(fingerprint(item)) && (!item.photo || item.photo.startsWith('data:image/'))
    } catch {
      return false
    }
  })
  return { good, rejected: file.items.length - good.length, expected: onChain.size }
}

export function openCaseFile(text, order) {
  const result = checkCaseFile(text, order)
  importEvidence(result.good)
  return result
}

// ---------------------------------------------------------------- lock

const LOCKED = 'who-broke-it/locked-case-file'
const ROUNDS = 600_000
const toText = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function keyFrom(passphrase, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Encrypts a case file, so that whoever carries it cannot read the photos. */
export async function lock(file, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify(file))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(passphrase, salt, ROUNDS), plain)
  return JSON.stringify({ kind: LOCKED, salt: toText(salt), iv: toText(iv), data: toText(new Uint8Array(data)) })
}

/** Returns the text of the case file inside. Text that is not locked comes back as it is. */
export async function unlock(text, passphrase) {
  let file
  try {
    file = JSON.parse(text)
  } catch {
    return text
  }
  if (file?.kind !== LOCKED) return text
  if (!passphrase) throw new Error('This case file is locked. Type its passphrase first, then open it again.')
  try {
    const key = await keyFrom(passphrase, toBytes(file.salt), ROUNDS)
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(file.iv) }, key, toBytes(file.data)))
  } catch {
    throw new Error('Wrong passphrase, or the file was changed.')
  }
}
