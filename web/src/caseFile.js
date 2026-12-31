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
