# Who broke it? Project document

**Blockchain Hackathon, Elan & nVision, IIT Hyderabad. Track 3, Returns and Disputes.**

| | |
|---|---|
| Live app | https://mra-2007.github.io/who-broke-it/ |
| Code | https://github.com/mra-2007/who-broke-it |
| Contract on Sepolia | [0x055E88A66166E5bC40511d442F237a0F7AB8061a](https://sepolia.etherscan.io/address/0x055E88A66166E5bC40511d442F237a0F7AB8061a) |
| Real orders and demo video | Linked at the top of the [README](https://github.com/mra-2007/who-broke-it#readme) |

**In one sentence:** a smart contract that holds the money for an order, follows the parcel through every pair of hands, and shares the loss fairly when something breaks inside a sealed box and nobody can know who did it.

## 1. The problem

In 2025, India's National Consumer Helpline received 60,969 complaints about defective or damaged products bought online, 75,426 about wrong products, and 61,056 about replacements or refunds that were not given. ([Inc42, from a government reply in the Lok Sabha](https://inc42.com/buzz/5-1-lakh-complaints-filed-against-ecommerce-platforms-in-2025-govt/))

A phone leaves a seller in perfect condition. It passes through a warehouse and a courier. The box arrives whole, the seal is whole, and the phone inside is broken. Every person signed "looks fine", and every one of them was honest about what they could see. Who pays?

Today a company with a stake in the answer usually decides.

- **Buyers lose.** In a case reported from Hyderabad in November 2026, a buyer paid ₹68,990 for a new laptop. The delivery agent refused an open-box check, and a used laptop was inside. After it was picked up, the refund was refused, and a consumer commission had to order it. ([Siasat](https://www.siasat.com/amazon-seller-fined-rs-68k-for-selling-used-laptop-as-new-to-hyderabad-buyer-3587029/))
- **Sellers lose.** They have days to prove what happened: [7 days on Meesho, 14 on Flipkart and 15 on Amazon](https://www.clickpost.ai/blog/return-fraud-statistics-india). The platform then decides the claim.
- **Nobody can prove hidden damage.** Freight companies call it concealed damage. In United States freight, when nobody can prove the cause, a common courtesy settlement has been [one third of the claim](https://www.redwoodlogistics.com/insights/how-do-you-handle-concealed-damage-freight-claims), because the shipper, the carrier or the receiver could each have caused it.

**The untapped opportunity:** freight companies have shared hidden losses, but by bargaining, after the event, and without looking at who breaks more parcels. We turn that into a rule that everyone accepts before the parcel moves, with the money already locked.

## 2. The solution

1. The buyer's payment goes into the contract. The seller, warehouse and courier each lock a deposit.
2. At every handover, the giver and the receiver sign the same scan: condition, seal, weight, and whether the box was opened.
3. If something goes wrong, the contract applies these rules in order.

| What happened | Who pays |
|---|---|
| Damage that everyone can see | Whoever had the item when the signed condition got worse |
| Hidden damage, and the seal broke or the weight changed | Whoever had it at that moment |
| Hidden damage with no clue | Every firm that held it since it was last opened, shared by track record |
| The parcel stops moving | Whoever has it when the time runs out |
| The signatures cannot settle it | Three jurors, drawn at random from people who locked a deposit |

**What is new here is the third row.** A firm's share grows with the losses it has carried and shrinks with the parcels it has handled. A careless firm pays more of every unexplained loss, even if no single case can be proven. An honest firm can avoid the risk by opening the box at handover, because that clears everyone before it. Simply charging whoever sealed the box would be unfair, since a drop can break a phone and leave the seal whole. Before signing for a sealed box, each firm sees the exact amount it is risking.

**Proof also unlocks money.** If the buyer and courier open the box together and sign that it is fine, the seller receives 90% at once. If it stays sealed, 50%. The rest follows when the return window ends.

## 3. Why this needs Web3

- **Who does not trust whom?** The seller, warehouse, courier and buyer. Each one saves money if another is blamed.
- **Why can none of them host the database?** The host could change a record, and would also hold the money and judge its own case.
- **Would a normal database do as well?** For tracking parcels, yes. For holding everyone's deposits and paying by a rule that no company controls, no. Our contract has no owner, no admin key and no way to be changed.

The **Try to cheat** page lets you test this. It sends six attacks to the contract, and every one is blocked.

## 4. Architecture

- **On the chain:** one contract, `CustodyEscrow`. It holds deposits and payments, checks signatures, keeps the time, draws jurors, and keeps track records and item histories.
- **Optional courier account:** `InsuredCourier`. An insurer pays the deposit, and the worker signs with the fingerprint, face or PIN on their own phone.
- **On the user's device:** the app, the photos and the AI photo check. The AI compares two photos of the item and marks what changed. It is evidence for jurors, and it never decides who pays. It does not judge tape or seals.
- **Live photo code:** a QR code made from the newest block can be put in a photo. It shows that the photo was taken after that block, unless somebody edited the code in.
- **Surprise checks:** about once a day, the hash of a new block picks one parcel in five. That box should be opened at the next handover, and the record shows if it was skipped. No company can choose or predict the pick.
- **Serial numbers:** typed at packing and again when the box is opened. The app says at once if they differ, which helps with fakes and mixed stock.
- **Privacy:** names, addresses and photos never go on the chain. Only a salted fingerprint of the evidence does. Serial numbers and AI reports stay private in the same way.
- **Tools:** Solidity, OpenZeppelin, Foundry, React and ethers. Signatures use EIP-712, ERC-1271 and passkeys.

The full design is in [ARCHITECTURE.md](https://github.com/mra-2007/who-broke-it/blob/main/docs/ARCHITECTURE.md).

## 5. How the item is linked to the chain

Each item has a chip with its own private key. The chip signs every handover together with the giver and the receiver, so a copied label fails. **In this prototype the chip is simulated in the browser.** If a person lies, the other side must sign the same lie, and a receiver who accepts a false "Perfect" takes on the damage. If the chip is moved to another item, the chain cannot see it. Production would need a chip that breaks when it is removed.

## 6. Limits we accept

- Nobody can see inside a sealed box. When there is no clue, an honest firm can pay a share.
- A buyer who opens a sealed box alone could lie. Costly items should be opened at the door.
- Two bribed jurors out of three could pass a false verdict.
- Deposits are large, so a real launch needs insurers or shared deposits.
- This is a prototype for test money. It has not had a professional audit.

## 7. Where it would start

Phones and laptops, where one loss costs more than the cover. One seller, one courier and one insurer are enough to begin. Next steps are a low-fee network, stablecoin payments, real chips, and links to courier scanners.
