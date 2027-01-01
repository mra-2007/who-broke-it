// Guided cases. Each step only pre-fills the form: the person can change anything, and the
// contract decides what happens.
import { CONDITION as C, NORMAL_WEIGHT, PARTY as P } from './domain.js'

const hand = (say, scan = {}, note = '', photo = null, serial = '') => ({
  do: 'handover',
  say,
  note,
  photo,
  serial,
  scan: { condition: C.Perfect, sealIntact: true, opened: false, weightGrams: NORMAL_WEIGHT, ...scan },
})
const verdict = (say, v) => ({ do: 'verdict', say, verdict: { completeHandover: false, ...v } })

const toTheDoor = [
  hand('The seller hands a sealed box to the warehouse. They photograph the item before it is sealed.', {}, 'Photo taken before sealing', 'cup.jpg'),
  hand('The courier collects it. The weight matches and the seal is whole.', {}, 'Picked up from dock 4'),
]
const goodDelivery = [
  ...toTheDoor,
  hand('The buyer takes the box without opening it. The seller gets 50% now, and their bond covers any refund.', {}, 'Left sealed with buyer'),
]
const openedDelivery = [
  ...toTheDoor,
  hand('The buyer and courier open it together and sign that it is fine. That proof pays the seller 90% now.', { opened: true }, 'Opened at the door, all fine', 'cup-door.jpg'),
]

export const STORIES = [
  {
    id: 'warehouse',
    title: 'Crushed at the warehouse',
    blurb: 'A return comes back broken. Everyone would normally blame the buyer.',
    steps: [
      ...openedDelivery,
      hand('The buyer changes their mind and sends it back, still perfect.', { opened: true }, 'Checked together, unused', 'cup-return.jpg'),
      hand('The courier drops it at the return desk. Still perfect.', {}, 'Return desk, no marks'),
      hand('The seller gets it back with a cracked saucer, and will not sign for "Perfect".',
        { condition: C.Damaged }, 'Box crushed, saucer cracked', 'cup-cracked.jpg'),
      { do: 'settle', by: P.Seller, say: 'It was perfect going into the warehouse and damaged coming out. Close the order.' },
    ],
  },
  {
    id: 'sealed',
    title: 'Broken inside a sealed box',
    blurb: 'The box looked fine at every step. Nobody could have seen the damage.',
    seedCourierRecord: true,
    steps: [
      ...goodDelivery,
      { do: 'dispute', by: P.Buyer, say: 'The buyer opens the box and finds a cracked saucer.', note: 'Unboxing photo', photo: 'cup-cracked.jpg' },
      { do: 'draw', say: 'Three jurors are drawn at random. The draw uses a block that did not exist when the claim was made.' },
      verdict('The jurors agree the damage is real, but no clue shows who did it.', { liable: P.Unknown, condition: C.Damaged }),
      { do: 'settle', by: P.Buyer, say: 'The loss is split by track record, so the firm that breaks more parcels pays more. The buyer pays nothing.' },
    ],
  },
  {
    id: 'brick',
    title: 'A brick in the return',
    blurb: 'The buyer keeps the cup and sends back something else.',
    steps: [
      ...goodDelivery,
      hand('The box looks perfect, but the courier\'s scale says it weighs 510 g less.', { weightGrams: 310 }, 'Sealed, feels light'),
      hand('The warehouse takes it in. The weight clue already points to the buyer.', { weightGrams: 310 }, 'Return desk'),
      hand('The seller receives the sealed box.', { weightGrams: 310 }, 'Received sealed'),
      { do: 'dispute', by: P.Seller, say: 'The seller opens it and finds a brick.', problem: 1, note: 'Brick, no cup', photo: 'brick.jpg' },
      { do: 'draw', say: 'Three jurors are drawn at random.' },
      verdict('The jurors see the photos and the weight change at the buyer\'s door.', { liable: P.Buyer, condition: C.Lost }),
      { do: 'settle', by: P.Seller, say: 'The seller keeps the full price. The courier and the warehouse are cleared.' },
    ],
  },
  {
    id: 'surprise',
    title: 'A surprise check',
    blurb: 'The chain picks which box must be opened. Nobody can prepare for it.',
    sandboxOnly: true,
    steps: [
      hand('The seller and the warehouse open the box at intake, and the cup is perfect.', { opened: true }, 'Checked at intake, all fine', 'cup.jpg'),
      { do: 'draws', say: 'The parcel sits in the warehouse. Nobody knows if its box will be opened at the next handover.' },
      hand('The draw picked this parcel, so the courier and the warehouse open it. The saucer is cracked, and the box looked fine from outside.', { condition: C.Damaged, opened: true }, 'Surprise check, saucer cracked', 'cup-cracked.jpg'),
      hand('The buyer looks at the crack, takes the cup anyway and gets money back.', { condition: C.Damaged, opened: true }, 'Opened at the door, buyer accepts the crack'),
      { do: 'settle', by: P.Buyer, say: 'The check caught it with only one suspect, so there is no dispute and no jury. Close the order.' },
    ],
  },
  {
    id: 'vanish',
    title: 'The parcel vanishes',
    blurb: 'The courier has it, then nobody does. No one files a claim.',
    sandboxOnly: true,
    steps: [
      ...toTheDoor,
      { do: 'skip', days: 3, say: 'Two days pass with no handover. The clock runs out while the courier has the item.' },
      { do: 'settle', by: P.Buyer, say: 'Anyone can now close the order. The buyer is refunded and the courier pays the seller.' },
    ],
  },
  {
    id: 'fake',
    title: 'A fake at the warehouse',
    blurb: 'Counterfeits. The warehouse opens the box before it takes the item in.',
    sandboxOnly: true,
    steps: [
      hand('The warehouse opens the box with the seller and finds a fake. Both sign that this is not the item that was sold.', { condition: C.Lost, opened: true }, 'Logo and weight are wrong'),
      { do: 'skip', days: 3, say: 'The order goes no further, and the clock runs out.' },
      { do: 'settle', by: P.Buyer, say: 'Close the order. The buyer is refunded, the seller gets nothing, and the warehouse is clear because it looked.' },
    ],
  },
  {
    id: 'mixed',
    title: "Another seller's unit",
    blurb: 'Mixed stock. The warehouse picks the wrong unit off the shelf.',
    sandboxOnly: true,
    steps: [
      hand('The warehouse opens the box at intake. It is the right item, and it is perfect.', { opened: true }, 'Checked at intake, all fine', 'cup.jpg', 'CUP-20418'),
      hand("The courier opens it at pickup and finds another seller's unit. The serial number gives it away, and both sign what they see.", { condition: C.Lost, opened: true }, 'Wrong unit in the box', null, 'CUP-77103'),
      { do: 'skip', days: 3, say: 'The order goes no further, and the clock runs out.' },
      { do: 'settle', by: P.Seller, say: "Close the order. The warehouse had the item when it changed, so it pays the seller in full. The buyer is refunded." },
    ],
  },
  {
    id: 'free',
    title: 'Run your own case',
    blurb: 'Choose every condition, clue and verdict yourself.',
    steps: [],
  },
]

/** How many story steps are already done, judged only by what is on the chain. */
export function stepsDone(history, skipped) {
  const counted = new Set(['HandedOver', 'DisputeOpened', 'JuryDrawn', 'DisputeResolved', 'OrderSettled'])
  return history.filter((e) => counted.has(e.name)).length + (skipped ? 1 : 0)
}
