# Who broke it?

**An escrow that follows a parcel through every pair of hands, works out who damaged it, and makes them pay.**

Track 3, Returns and Disputes.

| | |
|---|---|
| Live app | https://mra-2007.github.io/who-broke-it/ |
| Contract (Sepolia) | _the final version is about to be deployed_ |
| Demo video | _added before submission_ |

Each role (seller, warehouse, courier, buyer, jury) has its own page, and its key is the sign-in. One side signs what it sees, and the other side signs the same scan or answers with a different one. In this demo one browser holds every role's key. The **Try to cheat** page sends six attacks to the real contract, which refuses them all.

The live app opens in **Practice** mode, which runs the real contract on a private chain inside the page. You can try every case with no wallet and no test ETH.

## The problem

In a case reported from Hyderabad in November 2026, a buyer paid ₹68,990 for a new laptop. The delivery agent refused an open-box check. A used laptop was inside. It was picked up as a return, and then the refund was refused after an "internal investigation". A consumer commission had to order it. ([Siasat](https://www.siasat.com/amazon-seller-fined-rs-68k-for-selling-used-laptop-as-new-to-hyderabad-buyer-3587029/))

Sellers have the same problem from the other side: an item comes back broken, the platform takes the money from them, and no one shows what went wrong.

In both cases, the company that decides also runs the warehouse, picks the courier and holds the money.

## How it works

1. The buyer pays into escrow. The seller locks a bond, and the warehouse and courier lock theirs when they accept the parcel.
2. At every handover the giver, the receiver and the item's NFC chip sign the same scan: condition, seal, weight, and whether the box was opened.
3. The contract decides who pays:

| What happened | Who pays |
|---|---|
| Damage everyone can see | Whoever held the item when the signed condition got worse |
| Hidden damage, and the seal broke or the weight changed | Whoever held it at that moment |
| Hidden damage, no clue | Everyone who held it since it was last opened, split by track record |
| The parcel stops moving | Whoever has it when the clock runs out |
| Nobody can agree | Three randomly drawn, bonded jurors |

4. Proof unlocks money. If the buyer and courier open the box together at the door and sign that it is fine, the seller gets 90% at once. If it stays sealed, 50%. The rest follows when the buyer confirms or the return window ends.

If the buyer is already sure at the door, one more signature closes the order: the seller gets 100% and every deposit is free. The app offers this as an extra choice, never the default, and says that it gives up the return window.

5. Every firm sees its risk before it signs. For a sealed box the app shows the exact amount it would pay if the inside is broken and nobody can say when. Opening the box together takes that to zero.

### The AI, from the first photo to the last

A small vision model lines up two photos, says whether they show a different item, and marks the areas that changed. It works at three moments:

- **Before anyone signs.** Blurred, dark and reused photos get a warning. If the photo shows a change but the scan says nothing changed, both sides see that too.
- **When something is wrong.** The new photo is compared with the last one from an earlier handover.
- **Afterwards, as a detective.** It walks through every photo of the order, finds the first one that changed, and names who had the item in between.

- **It runs on the user's own device.** There is no server, API key or fee per check, and photos are never uploaded.
- **Anyone can check it.** The report names the exact model by its hash, and the report's own hash goes on the chain with the claim. **Save case file** moves the photos to a juror's device in a file locked with a passphrase. There, every item is checked against its fingerprint on the chain, and the same model can be run again.
- **It never decides who pays.** It is evidence for the jurors.

It marks areas that changed. It is not a trained damage detector, and it can miss small cracks. The sample photos in the app have their damage drawn on.

### Why the split matters

It is easy to say "the last person who signed for it is liable". That fails on a sealed box, because a courier who signs "looks fine" has not seen inside. We record what each person could actually see. When damage is certain but its source is not, a firm that breaks more parcels carries more of each unexplained loss. No one has to prove a single case for a careless firm to pay more over time.

This has a cost, and we state it openly: **in a case with no clue, honest firms pay a share too.** They can avoid it by opening the box at handover, which clears everyone before them.

## Why not a normal database?

The seller, warehouse, courier and buyer each gain by changing the record, and the platform is not neutral because its own warehouse may be at fault. Whoever hosts the database can edit it, and also holds the money. Here:

- no one can change a scan after three keys have signed it;
- the bonds are already locked, so a ruling pays out without anyone's approval;
- the contract has no owner, no admin key and no upgrade path.

## Linking the item to the chain

Each item carries an NFC chip that holds its own private key, such as the [Arx HaLo](https://arx-docs.vercel.app/HaLo/overview), whose key is designed never to leave the chip. The chip signs every handover, so a copied QR code or cloned label fails. In the app, press **Try it with a copied tag** to see it rejected.

**In this prototype the chip is simulated** by a key in the browser.

| If this lies | What happens |
|---|---|
| One party signs a false condition | The other must sign the same scan, and a receiver who accepts false "Perfect" takes on the damage |
| Giver and receiver lie together | They can only move visible damage between themselves. A holder who passed the item on as they received it is not charged for it |
| The chip is moved to another item | The chain cannot see this. It needs a tamper-evident mount, and the weight check catches crude swaps |
| Two of three drawn jurors are bribed | They can give a false verdict. Random draws and bonds raise the cost but do not remove the risk |

## The other three tracks, lightly

- **Counterfeits:** the item passport shows which seller first registered the chip, and every owner since. It proves origin, not that the first seller was honest.
- **Every item has a page.** On the testnet, a QR label opens the item's history on any phone. The label is only a link and can be copied. The chip is what proves the item.
- **Commingling:** a fake or a mixed-up unit is a dispute like any other, with the same suspects and the same bonds. Each unit belongs to one seller and can be in one order at a time, so stock is never interchangeable.
- **Payouts:** 90% at an opened delivery or 50% at a sealed one, safely, because the seller's bond covers a full refund.

A returned item keeps its worst signed condition, so it can never be listed as new again.

## Run it

Needs Node 22 and [Foundry](https://getfoundry.sh).

```bash
npm install
npm run test:contracts   # 55 Foundry tests, three of them fuzz tests
npm run test:web         # the app's client on the in-page chain, and the AI photo check
npm run dev              # open the printed address
```

`npm run build:contracts` recompiles the contract and refreshes the files the app uses.

### Deploy to Sepolia

Open the app, choose **Sepolia testnet**, then **Set up**. It makes a throwaway account in your browser, links to faucets, deploys the contract and publishes its source to Sourcify. No private key goes into a file or a terminal.

## Repository

```
contracts/src/CustodyEscrow.sol   orders, handovers, disputes, payouts
contracts/src/JuryPool.sol        juror bonds and the random draw
contracts/src/TrackRecord.sol     blame per parcel, used to split unexplained losses
contracts/src/ItemRegistry.sol    item passports
contracts/src/Vault.sol           balances and withdrawals
contracts/test/                   Foundry tests
web/src/chain/                    client, network, in-page chain, private evidence
web/src/ai/                       photo check: model, alignment, comparison
web/src/ui/                       the app
docs/ARCHITECTURE.md              design, money flow, security, privacy, cost, limits
```

## Limits

This is an unaudited prototype for test money only. Known limits are listed in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#limits).

MIT licence. The vision model is Google's MobileNet v1 (Apache 2.0), and the sample photos are CC0. See the NOTICE files in `web/public`.
