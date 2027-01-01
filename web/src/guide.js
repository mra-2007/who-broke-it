// The words of the built-in guide. Everything is written here, so it needs no server, key or fee.

/** What each page is for. */
export const PAGES = {
  home: ['Start here', 'A cup is sold, sent and sometimes sent back. You play everyone who touches it. Nothing here uses real money.'],
  seller: ['You are the seller', 'You list the cup, hand it to the warehouse, and check it if it comes back.'],
  warehouse: ['You are the warehouse', 'You check the parcel in, then hand it to the courier. A returned parcel passes through you again.'],
  courier: ['You are the courier', 'You take the parcel from the warehouse to the buyer, and bring returns back.'],
  buyer: ['You are the buyer', 'You pay, check the parcel at the door, then keep it or send it back.'],
  jury: ['You are the jury', 'You are needed only when the signatures cannot settle who broke it. Look at the photos, then decide.'],
  case: ['One order, start to end', 'You see who had the parcel, what each one signed, and who pays.'],
  code: ['A live code', 'Hold this next to the item while the other person takes a photo. It helps to show that the photo is new.'],
  item: ['The life of one item', 'Its chip, its worst recorded condition and its past orders.'],
  cheat: ['Attack the system', 'You play a dishonest company. Each button sends a real attack, and the contract should block it.'],
  dashboard: ['For the company', 'Losses by courier, warehouse and route. The parcels are made up. Press a bar to see only its parcels.'],
  companies: ['Connect a company', 'How a warehouse or courier signs scans from its own software. Press Run it here to see the code work.'],
  live: ['On the real testnet', 'Look at finished orders first. Then run your own case, and the app tells you what to press.'],
  setup: ['Use the real testnet', 'This is only for showing it on a public blockchain. To learn the app, use Practice at the top.'],
}

/**
 * The next step, by the button it belongs to: `[what to do, what it means for your money]`.
 * If a page shows several of these buttons, the first in this list is the one to press.
 */
export const STEPS = {
  resume: ['You have an order that is not finished. Carry on with it.', null],
  next: ['Your part is done. Go to the page of the person who has to act now.', null],
  paid: ['The order is finished. See who paid and why.', null],
  offer: ['Look at the parcel, choose its condition, then sign what you see. A photo helps you later.', 'Signing is free. Be honest: if you sign that it is fine and it gets worse while you have it, you pay.'],
  answer: ['Someone has signed what they saw. If you see the same, sign too. If not, press "I see something else".', 'If you are receiving the parcel, new damage is yours from now on. A warehouse or courier also locks a deposit the first time.'],
  choose: ['Happy with the cup? Press Keep it. You can also send it back, or report a hidden problem.', 'Keeping it pays the seller the rest and frees every deposit. Sending it back in good condition refunds you.'],
  close: ['Everything is checked. Close the order.', 'Everyone is paid in one go, and unused deposits are free again.'],
  draw: ['Draw three jurors. Nobody can choose them.', 'The person who reported the problem has already paid the jury fee.'],
  verdict: ['Compare the photos, choose what happened, then sign. Two of three jurors must agree.', 'The verdict decides whose deposit pays. If nobody can say who did it, the firms share it by track record.'],
  handover: ['Check what both people see, then sign for them. In real life each one uses their own phone.', 'If the condition got worse, the person handing it over pays for that.'],
  report: ['Say what is wrong, add a photo, then send it to a jury.', 'A report costs 5% of the price. A seller, warehouse or courier found at fault pays it back.'],
  skip: ['Nobody is moving the parcel. Jump ahead to see what happens.', 'Whoever has the parcel when time runs out pays for it.'],
  withdraw: ['The order is closed. The buyer can take their money out.', 'Money you are owed stays yours in the contract until you take it.'],
  buy: ['Buy the cup.', 'Your money goes to the contract, not to the seller. The seller also locks a deposit, so a refund is always covered.'],
  elsewhere: ['Nothing waits for you here. Another person has to act on this order.', null],
  empty: ['Nothing is here yet. List a cup as the seller first.', null],
  list: ['Put the cup up for sale.', 'This locks 115% of the price as your deposit. You get it back when the order closes, unless you broke the item.'],
  trick: ['Pick an attack and press Try it.', 'The contract should block every attack. A block means the protection works, so nothing is wrong.'],
  signin: ['Set up a test account, or switch to Practice, which needs nothing.', null],
  account: ['Make a test account. It lives only in this browser.', 'Use it for free test ETH only. Never send real money to it.'],
  fund: ['Copy your address, then ask a faucet for free test ETH.', 'Test ETH has no value.'],
  deploy: ['Put the contract on the testnet.', 'It uses a tiny amount of test ETH.'],
  opened: ['Setup is done. Now run a case.', null],
  case: ['Press a case. The app opens the order, then tells you what to do at each step.', 'It uses free test ETH, which has no value.'],
  start: ['Open the seller page and list a cup. After each step, the app shows you who acts next.', 'Practice money is not real, so you cannot lose anything.'],
}

/** Common questions. `also` holds other words people may type. */
export const QUESTIONS = [
  { q: 'Is this real money?', a: 'No. Practice runs inside this page, and Sepolia uses free test ETH. Rupee amounts are only labels.', also: 'pay cost free rupees eth safe lose' },
  { q: 'What does it cost to use?', a: 'Signing, photos and AI checks are free. Sending a step to the blockchain costs a small network fee, which anyone can pay for you. The case page shows it for each order.', also: 'fee gas price charge expensive' },
  { q: 'Why is my money locked?', a: 'It is a deposit. The seller, warehouse and courier each lock 115% of its price, so damage is always covered. You get it back when the order closes, less anything you have to pay.', also: 'deposit bond stuck' },
  { q: 'How do I get a refund?', a: 'On the buyer page, press Send it back and hand it to the courier. When the seller has checked it, or their time runs out, you are refunded. Damage you caused is taken off.', also: 'return money back send' },
  { q: 'The item came broken. What now?', a: 'If you can see it at the door, press "I see something else" and choose the real condition. If you find it later, press "Something is wrong with the item" and add a photo.', also: 'damaged wrong fake different cracked problem report' },
  { q: 'Who pays when nobody knows who broke it?', a: 'The seller, warehouse and courier share it. A firm that has broken more parcels pays a bigger share. The buyer does not pay, unless a clue or the jury points to them.', also: 'fault blame liable share split' },
  { q: 'How do I avoid blame as a warehouse or courier?', a: 'Open the box together before you sign. Then you only answer for what happens after that. Never sign for damage you did not cause. Report it instead.', also: 'courier protect risk honest' },
  { q: 'Where do I log in?', a: 'You do not. Each role has a key kept in this browser, and that key is the sign-in. In this demo you hold every key, so you can play every side.', also: 'login password email account signup sign key wallet' },
  { q: 'Can I sign with my fingerprint?', a: 'Yes, as the courier. Press Turn on fingerprint signing on the courier page. An insurer pays the deposit, and it starts with the next item that is listed.', also: 'face pin passkey biometric touch insurer insurance wallet' },
  { q: 'What does the AI do?', a: 'It compares photos on your own device and marks what changed. It also warns about blurred, dark or reused photos. It never decides who pays.', also: 'photo picture detective camera artificial' },
  { q: 'How do I prove that a photo is new?', a: 'Press Prove this photo is new, and put the code it shows in the picture, next to the item. The code did not exist before, so an old photo does not have it. It does not stop somebody who edits the code into a picture.', also: 'live code qr fresh old time when date' },
  { q: 'How are fakes and mixed stock caught?', a: 'Write down the serial number when the item is packed. Whoever opens the box later types the one they see, and the app says at once if they differ. Serial numbers stay on your device.', also: 'serial imei counterfeit swap wrong unit number' },
  { q: 'Who can see my photos?', a: 'Only you, unless you save a case file and share it. The blockchain gets a fingerprint of the photo, not the photo.', also: 'privacy private data' },
  { q: 'What if the other person never signs?', a: 'Report it. A jury can complete the handover for them. If nobody does anything, the clock runs out and whoever has the parcel pays.', also: 'refuse stuck ignore clock deadline late lost' },
  { q: 'Who are the jurors?', a: 'Three people drawn at random from a pool. Each has put down a deposit, and nobody involved in the order can be drawn. In this demo, the browser plays them.', also: 'jury judge dispute vote' },
]

const words = (text) => text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []
const FILLER = new Set('a an and are can do does for how i if in is it my of on or the this to what when where who why will with'.split(' '))

/** The questions that fit what somebody typed, best first. Everything if they typed nothing useful. */
export function findAnswers(text) {
  const wanted = words(text).filter((w) => !FILLER.has(w))
  if (!wanted.length) return QUESTIONS
  const hits = (word, part) => words(part).some((w) => w.startsWith(word) || (w.length > 3 && word.startsWith(w)))
  return QUESTIONS
    .map((x) => ({ x, score: wanted.reduce((n, w) => n + (hits(w, x.q) ? 3 : hits(w, x.also) ? 2 : hits(w, x.a) ? 1 : 0), 0) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((r) => r.x)
}
