import { PARTY } from './domain.js'

/** `steps` is shown to somebody who has no parcels yet. */
export const ROLES = [
  { id: 'seller', name: 'Seller', party: PARTY.Seller, pitch: 'List an item, and prove that you sent it whole.',
    steps: ['List the item. This locks a deposit, so a buyer can always be refunded.', 'Hand it over. You and the warehouse sign the same scan, with a photo.', 'The order closes and your deposit is free, unless the item broke while you had it.'] },
  { id: 'warehouse', name: 'Warehouse', party: PARTY.Warehouse, pitch: 'Check parcels in, check them out, stay clear of blame.',
    steps: ['The seller signs the parcel over to you. Check it before you agree.', 'Your first signature locks a deposit. From then on, new damage is yours.', 'The courier signs, and the parcel is their responsibility.'] },
  { id: 'courier', name: 'Courier', party: PARTY.Courier, pitch: 'Weigh it, scan it, sign it, deliver it.',
    steps: ['The warehouse signs the parcel over to you. You see what a sealed box could cost you.', 'At the door, open the box with the buyer. That clears you of older damage.', 'A return comes back through you, with the same signatures.'] },
  { id: 'buyer', name: 'Buyer', party: PARTY.Buyer, pitch: 'Pay safely. Return it without a fight.',
    steps: ['Pay into the contract. The seller never holds your money before delivery.', 'Check the parcel with the courier, and sign only what you see.', 'Keep it, or send it back within 7 days. Report hidden damage with a photo.'] },
  { id: 'jury', name: 'Jury', party: null, pitch: 'Look at the evidence and earn a fee for a fair verdict.',
    steps: ['Someone reports damage that the signatures cannot explain.', 'Three jurors are drawn at random from people who put down a deposit.', 'Two of the three must agree. The contract then pays everyone.'] },
]
