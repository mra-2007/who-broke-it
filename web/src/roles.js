import { PARTY } from './domain.js'

export const ROLES = [
  { id: 'seller', name: 'Seller', party: PARTY.Seller, pitch: 'List an item, ship it, get paid at the door.' },
  { id: 'warehouse', name: 'Warehouse', party: PARTY.Warehouse, pitch: 'Check parcels in, check them out, stay clear of blame.' },
  { id: 'courier', name: 'Courier', party: PARTY.Courier, pitch: 'Weigh it, scan it, sign it, deliver it.' },
  { id: 'buyer', name: 'Buyer', party: PARTY.Buyer, pitch: 'Pay safely. Return it without a fight.' },
  { id: 'jury', name: 'Jury', party: null, pitch: 'Look at the evidence and earn a fee for a fair verdict.' },
]
