// A handover has two sides, on two pages. The giver signs what they see and leaves it as an offer.
// The receiver signs the same scan, or answers with a different one. The chain only sees the result.
import { PARTY, ROUTE, S, holderAt, partyName } from './domain.js'

/** @param store `{ get(key), set(key, value) }`, kept in the browser for testnet orders */
export function createOffers(store) {
  const all = () => store.get('offers') ?? {}
  return {
    /** The open offer for the order's next handover, if there is one. */
    get({ id, nextLeg, condition }) {
      const offer = all()[id]
      return offer && offer.leg === nextLeg && offer.scan.condition >= condition ? offer : null
    },
    put(id, offer) { store.set('offers', { ...all(), [id]: offer }) },
  }
}

export async function makeOffer(client, { orderId, leg, scan, party }) {
  return { leg, scan, by: party, sig: await client.signScan({ orderId, leg, scan }, await client.signerOf(party, orderId)) }
}

/** The other side signs the same scan, and the chip signs too. The result is ready to send. */
async function countersign(client, { orderId, offer, party, chip }) {
  const { leg, scan } = offer
  const [mine, tag] = await Promise.all([await client.signerOf(party, orderId), chip].map((w) => client.signScan({ orderId, leg, scan }, w)))
  const [giver, receiver] = ROUTE[leg][0] === party ? [mine, offer.sig] : [offer.sig, mine]
  return { orderId, scan, sigs: { giver, receiver, tag } }
}

/** Accepting an item locks a bond the first time, so make sure there is one for every parcel. */
async function readyBonds(client, items) {
  const { leg } = items[0].offer
  if (leg === 0) return client.prepareCast(() => {}, { parcels: items.length })
  if (leg !== 1) return
  const parcels = {}
  for (const { orderId } of items) {
    const { address } = await client.signerOf(PARTY.Courier, orderId)
    parcels[address] = (parcels[address] ?? 0) + 1
  }
  for (const [courier, n] of Object.entries(parcels)) await client.prepareCast(() => {}, { parcels: n, courier })
}

export async function acceptOffer(client, item) {
  const signed = await countersign(client, item) // first, while the person's click still counts for a fingerprint prompt
  await readyBonds(client, [item])
  return client.submitHandover(signed)
}

/** The buyer accepts an opened delivery and keeps the item, so the seller is paid in full at once. */
export async function acceptAndKeep(client, item, round) {
  return client.deliverAndClose(await countersign(client, item), round)
}

/** Accepts many offers in one transaction. */
export async function acceptAll(client, items) {
  const signed = []
  for (const item of items) signed.push(await countersign(client, item)) // one by one, because a device shows one prompt at a time
  await readyBonds(client, items)
  return client.submitBatch(signed)
}

export const JURY = 'jury'

/**
 * What has to happen next on an order: `{ who, kind, text }`. `who` is a party, or JURY.
 * Returns null once the order is closed.
 */
export function nextTask(order, offer, now) {
  const { status, nextLeg } = order
  if (status === S.Listed) return { who: PARTY.Buyer, kind: 'buy', text: 'For sale' }
  if (status === S.Disputed) return { who: JURY, kind: 'jury', text: 'A hidden problem was reported. The jury has to decide.' }
  if (status === S.Settled || status === S.Cancelled) return null
  if (now > order.deadline) {
    const owner = status === S.Delivered ? PARTY.Buyer : PARTY.Seller
    return { who: owner, kind: 'expired', text: 'The clock ran out. Anyone can close this order now.' }
  }
  if (status === S.Returned) return { who: PARTY.Seller, kind: 'accept', text: 'The item is back. Check it, then close the order.' }
  const [giver, receiver] = ROUTE[nextLeg]
  if (offer) {
    const who = offer.by === giver ? receiver : giver
    return { who, kind: 'answer', text: `The ${partyName(offer.by).toLowerCase()} has signed. Do you see the same thing?` }
  }
  if (status === S.Delivered) return { who: PARTY.Buyer, kind: 'choose', text: 'Keep it, or send it back.' }
  return { who: holderAt(nextLeg), kind: 'offer', text: `Hand it to the ${partyName(receiver).toLowerCase()}.` }
}
