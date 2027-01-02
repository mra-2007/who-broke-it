# Architecture

## Parts

```mermaid
flowchart LR
  subgraph Device["Phones and browsers"]
    G[Giver key] --> SIG
    R[Receiver key] --> SIG
    T[NFC chip key] --> SIG[Three signatures on one scan]
    P[Photos and notes] -->|salted hash only| SIG
  end
  SIG -->|anyone can relay| E[CustodyEscrow]
  E --- V[Vault: bonds and balances]
  E --- J[JuryPool: random draw]
  E --- K[TrackRecord: blame per parcel]
  E --- I[ItemRegistry: passports]
```

The four modules on the right are abstract contracts that `CustodyEscrow` inherits, so there is one deployment and one address.

One optional contract stands beside it. `InsuredCourier` is a courier account with two keys: an insurer deploys it and pays its bond, and the courier signs scans with a passkey on their own device. The escrow checks that signature through ERC-1271, with the P-256 curve that phones use. The insurer can add to the bond, take back money that no order has locked, and report a hidden problem for the courier. It cannot sign a scan. The courier cannot move money.

## Life of an order

```mermaid
stateDiagram-v2
  [*] --> Listed: list (seller bond locked)
  Listed --> Cancelled: cancel
  Listed --> Outbound: buy (price in escrow)
  Outbound --> Delivered: third handover (50% or 90% to seller)
  Outbound --> Settled: clock runs out
  Delivered --> Settled: buyer confirms or signs, or window ends
  Delivered --> Returning: fourth handover
  Returning --> Returned: sixth handover
  Returning --> Settled: clock runs out
  Returned --> Settled: seller confirms, or window ends
```

From Outbound, Delivered, Returning or Returned, any party can open a dispute. That freezes the clock. After the verdict the order carries on from the same point.

## Who pays

Each condition has a loss: Perfect 0%, Worn 20%, Damaged 60%, Lost 100% of the price. When an item gets worse, only the added loss is charged. For an item that was already worn when listed, losses are scaled so that losing it still costs its full price.

**Visible damage.** Charged to the giver at the handover where the signed condition got worse. The receiver will not sign for "Perfect" if it is not, because the next drop would then be theirs.

**Hidden damage.** The jury confirms that it is real and may name someone. If it cannot, the contract:

1. takes everyone who held the item since a scan last had `opened = true`;
2. charges one of them in full if the seal broke, or the weight moved by more than 3%, while they had it;
3. otherwise splits the loss in proportion to each firm's risk:

```
risk = (2 + losses carried) / (100 + parcels handled)
```

The `2` and `100` mean a newcomer starts as an average firm with a 2% loss rate. A bad firm gains little by starting again under a new address, and a good one earns its way below that. Buyers are never scored, and pay only when a clue or the jury points at them.

**Swapped, fake or mixed stock.** These use the same suspects and the same split. If the box was never opened after packing, the seller stays a suspect, which is right for a fake that was packed at the start. The reason is part of the private evidence, not the chain.

**Whoever ends up with the item gets the compensation.** If the buyer keeps it, the seller is paid in full and the buyer is compensated. If it goes back, the buyer is refunded and the seller is compensated.

**Closing with a signature.** The person who has the item can sign `Close(orderId, nextLeg, round, condition)` and anybody can send it, so they pay no gas. It names the step, the number of disputes and the condition, so a later handover, dispute or new damage cancels it. At the door it can share one transaction with the delivery.

**A refused handover.** If jurors complete a handover for a receiver who refused to sign, that receiver becomes a suspect like anyone else who accepts the item.

**Visible and hidden are different at the door.** A courier who opens a sealed box and finds damage should not sign for it, because that accepts all of it. Reporting it lets the jury share the loss. The app warns the courier about this.

## Bonds always cover the worst case

A bond is the price plus three jury fees. One party can cause at most 100% of the loss, and can owe at most three fees, because each of the other three parties can dispute once. If an item is returned, the seller's bond gives back the 50% or 90% advance. A fuzz test checks that every settlement conserves money exactly and leaves nothing locked.

## Disputes

- The claimant pays 5% of the price. A seller, warehouse or courier found at fault repays it.
- Three jurors are drawn from a bonded pool, never from the parties. The seed is the hash of a block that did not exist when the dispute was opened. The pool is fixed at that moment too: later jurors cannot be drawn, and nobody can leave until the draw. Without this, somebody who had seen the seed could add fake jurors until the draw favoured them.
- Jurors sign off-chain. One transaction carries two or three matching signatures, so jurors pay no gas.
- Jurors can also complete a handover that the receiver wrongly refuses to sign. Without that, a buyer could ruin a courier by never answering the door.
- If jurors never answer, the signed record stands and the fee is returned.

## AI photo check

The model is MobileNet v1 (3.3 MB, trained by Google on everyday photos, used unchanged). It turns every 8 x 8 pixel cell of a photo into a description, and code in `web/src/ai/compare.js` does the rest:

1. Compare whole-picture descriptions. Below 0.70 similarity it reports a different item. Between 0.70 and 0.92 it says the photos cannot be compared.
2. Match cells between the photos and find the shift, turn and zoom that lines them up.
3. Redraw the first photo in the second one's position, compare cell by cell, and box the groups that differ.

The report holds the model's hash, the similarity, the finding and the boxes. It is hashed together with the photo, the note and a random salt, and that hash goes on the chain with the claim. It runs on the CPU, not the graphics card, so that devices agree. A second run counts as confirmed if the finding is the same and the similarity is within 0.02.

**Around the comparison** (`photo-rules.js`, `trace.js`): sharpness, brightness and a tiny grey copy of each photo catch blurred, dark and reused pictures before signing. These only warn. The detective compares each photo with the first one and stops at the first change. The people it names had the item between the last clean photo and the changed one. That is a lead from photos, so it can be narrower than the contract's own list of suspects, which trusts only signed scans.

**What we measured.** On one sample photo, nine simulated re-takes (moved, turned, relit, noisy) had a peak change score of at most 0.13. Eight versions with drawn-on cracks and chips scored 0.26 or more. The limit is set at 0.17. Two different items scored 0.31 and 0.46 similarity, against at least 0.96 for the same item re-taken. This is a small test with drawn damage, not an accuracy figure.

**What matters most is the angle.** We also tried it on frames from real phone videos of undamaged objects. At almost the same angle it rarely marked a change. After a small movement of the camera it wrongly marked one in about a third of them. So the app shows the earlier photo to match, and says to take the photo again if the angle differs.

**What it cannot do.** It needs photos from a similar angle, can miss small or faint damage, and cannot tell a good fake from the real item.

## Surprise checks

`web/src/surprise.js` works only from public data, so the contract did not change. Every 7,200 blocks (about a day) there is a draw: `keccak256(blockHash, contract, orderId) mod 5 == 0` picks the parcel. Blocks count once they are 3 deep. A pick stays due until a signed scan says that the box was opened, which the contract already stores. The practice chain draws every 250 blocks.

The chain does not force a check, and two people can sign that they opened a box when they did not. A receiver who does that takes on the damage. A block proposer could influence a draw slightly.

## Security

| Risk | Defence |
|---|---|
| Reentrancy | One external payment function, `withdraw`, which updates state first and uses OpenZeppelin's guard |
| A recipient that rejects payment | Payouts are balances that the owner withdraws, so no one can block a settlement |
| Replayed signatures | EIP-712 with chain id and contract address, plus order id and handover number |
| Registering someone else's chip | The chip must sign the first registration |
| Fake improvement of condition | Conditions can only get worse |
| Binding someone without consent | The warehouse and courier are bonded only when they sign to receive |
| Track records padded with fake orders | No record counts as better than 1 loss in 200 |
| A page that leaks the browser's key | The published page may only talk to itself, three Sepolia nodes and Sourcify |
| Admin abuse | There is no admin |

## Privacy

On chain: account addresses, price, condition, weight, seal and a salted hash of the evidence. Names, addresses, photos, notes, serial numbers and AI reports stay on the device, unless someone saves a case file and sends it to a juror. That file is encrypted with a passphrase (AES-GCM, with the key made by 600,000 rounds of PBKDF2). Photos are redrawn before they are stored, which drops the location and camera data that phones add. The salt stops anyone guessing a short note from its hash.

Order prices and account activity are public, so a firm's volume can be estimated. The item page does not show the owner's address, but anyone can still read it on the chain. Buyers should use a fresh address per order.

## Cost

Gas per transaction, measured by running the app's own client on its in-page chain:

| Step | Gas |
|---|---|
| Deploy (once) | 5,126,000 |
| List, first time for an item | 238,000 |
| Buy | 36,000 |
| One handover | 63,000 to 100,000 |
| Settle | 197,000 |
| **A full return: list, buy, six handovers, settle** | **946,000** |

A disputed order adds a report, a jury draw (about 184,000) and a verdict.

**Sepolia charges more for new storage than these figures.** We simulated the calls on the live testnet on 31 December 2026, with the version before the last small changes: listing 1,134,000, one handover about 190,000 to 207,000, a jury draw 706,000, a verdict 1,011,000 and settling 363,000. The real deployment used 34.3 million. The app sizes its accounts for this. A chain that uses the same pricing would cost more than the estimate below.

**Savings that need no change to the contract.**

- *One van, one transaction.* The app sends many signed handovers together through Multicall3. Simulated on Sepolia with 10 parcels, warehouse intake fell from 112,000 to 77,000 gas each, which is 31% less. Courier pickup fell by 32% and delivery by 25%. A bad signature stops only its own parcel.
- *Jurors join only when a dispute starts* in the demo, so an order without one needs no juror accounts.
- *Signed receipts kept off the chain* would be the next saving. We store every handover so that nobody has to keep a receipt safe or show it in time.
- *Signatures, photos and AI checks cost nothing,* because they never go on the chain.

At 0.01 to 0.1 gwei on a layer 2 and an ETH price of $2,300 (both assumptions), 946,000 gas costs about $0.02 to $0.22, or roughly ₹2 to ₹20, before the layer 2's data fee. One guide calls [0.1 gwei typical on Base](https://openliquid.io/blog/base-chain-gas-fees-explained/). A van-load of handovers can share one transaction, because `handover` does not care who sends it. The practice chain has no Multicall3, so there the app uses a small stand-in with the same interface.

On Ethereum mainnet this would cost too much for ordinary parcels. The prototype is on Sepolia, and a real launch would use a layer 2 and a stablecoin.

## Limits

- **The chip is simulated.** Real chips need a phone or scanner integration, and the exact signing format must be checked against the chip.
- **Honest firms can pay a share** of a loss with no clue. That is the price of not inventing a culprit.
- **Sealed swaps by weight match.** A swap that keeps the weight and seal leaves no clue.
- **Jurors can be bribed**, and one person can hold several juror seats by paying several bonds before a dispute starts. Production would need a larger pool, slashing and a verifiable random function.
- **Leaving the jury can be delayed.** Jurors cannot leave while a draw is due, so somebody who keeps paying for small disputes can hold them up. Anyone can make the draw, which clears it.
- **Block proposers** have slight influence over the block hash used for the draw.
- **Track records can be padded** with fake orders. The floor of 1 loss in 200 limits the gain, and it costs gas and locked capital, but a real launch should count only orders from verified firms.
- **Bonds tie up capital.** Each firm locks 115% of the price until the order closes. Insurers or pooled bonds would be needed at scale. The app shows this for the courier only, with your test account as the insurer.
- **A passkey belongs to one web address.** Keys made on this site work only on this site, and a lost passkey needs a new courier account. An open order keeps the account it was listed with.
- **One fixed route**: one warehouse and one courier, the same both ways.
- **Test money only.** The contract is not audited.

## Next

Reading serial numbers from photos, real NFC chips, stablecoin payments, insurers for sellers and warehouses too, a smaller bond for a seller who waits for the full payment, track records weighed by value, and routes with several couriers.
