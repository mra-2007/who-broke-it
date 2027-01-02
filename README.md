# Who broke it?

[![Tests](https://github.com/mra-2007/who-broke-it/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mra-2007/who-broke-it/actions/workflows/ci.yml)

**An escrow that follows a parcel through every pair of hands, works out who should pay, and pays from money that was already locked.**

[![The front page of the app: a sealed parcel on a conveyor belt](docs/images/home.jpg)](https://mra-2007.github.io/who-broke-it/)

Track 3, Returns and Disputes.

| | |
|---|---|
| Live app | https://mra-2007.github.io/who-broke-it/ |
| Contract (Sepolia) | [`0x055E88A66166E5bC40511d442F237a0F7AB8061a`](https://sepolia.etherscan.io/address/0x055E88A66166E5bC40511d442F237a0F7AB8061a) ([deployment transaction](https://sepolia.etherscan.io/tx/0x18169e11e62ef9fae27518dfe335b5a4191c839ae1c6d10d3886f1f772741334), [verified source](https://repo.sourcify.dev/11155111/0x055E88A66166E5bC40511d442F237a0F7AB8061a)) |
| Real orders on Sepolia | Two full disputes, [listed below](#real-orders-on-sepolia) |
| Demo video | _added before submission_ |
| Project document | [PROJECT.md](docs/PROJECT.md) or [PDF](docs/PROJECT.pdf): problem, solution and architecture |

## Short answers

| | |
|---|---|
| Who does not trust whom? | The seller, warehouse, courier and buyer. Each one saves money if another is blamed. |
| Why not a normal database? | Whoever hosts it can change a record, and also holds the money. This contract has no owner and no admin key. |
| Does it work? | Yes. Two full disputes ran on Sepolia, and every case can be played in the browser. 68 contract tests and 33 app tests pass. |
| How is the item linked to the chain? | Its chip signs every handover, so a copied label fails. The chip is simulated in this prototype. |
| What is new? | Hidden damage with no clue is shared by track record, from money locked in advance. Careless firms pay more. |
| What stays private? | Names, photos, notes and serial numbers. The chain gets one salted hash. |
| What does it cost? | A full return takes about 946,000 gas on a standard chain. That is roughly ₹2 to ₹20 on a low-fee network, if gas costs 0.01 to 0.1 gwei and ETH costs $2,300, before data fees. Many parcels can share one transaction. Sepolia charges more, and [the details are here](docs/ARCHITECTURE.md#cost). |
| Could a real network use it? | As a pilot, yes, once it is audited: one phone or laptop seller, one courier, and one insurer who posts the deposits. A company signs scans with its own key, and [example code](web/src/examples/scanner.js) already runs. No company uses it yet, and ready-made links to courier systems come later. |


Each role (seller, warehouse, courier, buyer, jury) has its own page, and its key is the sign-in. One side signs what it sees, and the other side signs the same scan or answers with a different one. In this demo one browser holds every role's key. A built-in guide shows a new user what to do next and what it means for their money. The **Try to cheat** page sends six attacks to the real contract, which refuses them all. The **Dashboard** page shows what a logistics company would get from the record: loss by courier, warehouse and route, open claims and money at risk. Its parcels are sample data and labelled as such. Only the last section is read from the contract.

The live app opens in **Practice** mode, which runs the real contract on a private chain inside the page. You can try every case with no wallet and no test ETH.

## Real orders on Sepolia

| Case | Result | Key transactions |
|---|---|---|
| [Broken inside a sealed box](https://mra-2007.github.io/who-broke-it/#live/order/1) | The jury found real damage and no culprit. The seller, warehouse and courier paid 19.99%, 19.99% and 20.02% of the price, and the buyer got 60% back. The firms were new, so their shares were almost equal. | [delivery](https://sepolia.etherscan.io/tx/0xa28b3669b019f6d718b705fab76303269b0699b1262407b3bc3e67d483f72d47), [report](https://sepolia.etherscan.io/tx/0x274a1e9ea7d45a78b5740f5af81ab0ce1f627a4ba0121451becf6b5fc048443e), [jury drawn](https://sepolia.etherscan.io/tx/0xa8dd3e4d2ed367ab86c297cb77e85b30ea198d3cc44b18a246e325eeeae7b21f), [verdict](https://sepolia.etherscan.io/tx/0x5b475a12cb197e460f912316c17eb1f1d999d124f2b2155c472822c49d569344), [payout](https://sepolia.etherscan.io/tx/0x385fba575542cb8aba1d0e14d7cde8b3f0a961b9a5a81bd9f9a25ae2dc1f47c4) |
| [A brick in the return](https://mra-2007.github.io/who-broke-it/#live/order/3) | The box was 510 g lighter when the buyer gave it back. The jury found the buyer liable, and the seller kept the full price. | [weight clue](https://sepolia.etherscan.io/tx/0x976926aba3b20598a903b23d6da7d5f0d1686536e090bc1377423a815cac9269), [report](https://sepolia.etherscan.io/tx/0xae68ecff3307e5ff3400fe19d741959f124b4895cf92d0256d485505bb498b22), [jury drawn](https://sepolia.etherscan.io/tx/0xc10ca4575ce757616a70be701861b0c1c903d64a233b0088a6750f0a270f3e89), [verdict](https://sepolia.etherscan.io/tx/0xa57dcf6e58b15ea1c06da7573b68102fbe46ce37564eba1f9b4434ef6ce271e3), [payout](https://sepolia.etherscan.io/tx/0x91cbe8ba786e6205fc071f2a322282991ba5c61954420819e29a016d45fe4c93) |

One person played every role, with test accounts and test ETH.

## The problem

In 2025, India's National Consumer Helpline received 60,969 complaints about defective or damaged products bought online, 75,426 about wrong products, and 61,056 about replacements or refunds that were not given. ([Inc42, from a government reply in the Lok Sabha](https://inc42.com/buzz/5-1-lakh-complaints-filed-against-ecommerce-platforms-in-2025-govt/))

In a case reported from Hyderabad in November 2026, a buyer paid ₹68,990 for a new laptop. The delivery agent refused an open-box check. A used laptop was inside. It was picked up as a return, and then the refund was refused after an "internal investigation". A consumer commission had to order it. ([Siasat](https://www.siasat.com/amazon-seller-fined-rs-68k-for-selling-used-laptop-as-new-to-hyderabad-buyer-3587029/))

Sellers have the same problem from the other side. When a return comes back broken, a seller on Amazon can file a [SAFE-T claim](https://sellercentral.amazon.com/seller-forums/discussions/t/45d6f0b0-08c9-4cba-8739-940d50dc95b8), and Amazon decides it.

In both cases a company with a stake in the answer decides. Neither side gets a shared, signed record of who had the item when it changed.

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

![Nobody knows who broke the cup, so the seller, the warehouse and the courier share the loss. The courier has a worse record and pays more.](docs/images/result.jpg)

*Practice mode: hidden damage with no clue. The courier has a worse record, so it pays ₹514 and the others pay ₹343 each.*

4. Proof unlocks money. If the buyer and courier open the box together at the door and sign that it is fine, the seller gets 90% at once. If it stays sealed, 50%. The rest follows when the buyer confirms or the return window ends. The seller's own bond is 115% of the price, so this helps most when an insurer posts the bond, or when the buyer closes the order at the door.

If the buyer is already sure at the door, one more signature closes the order: the seller gets 100% and every deposit is free. The app offers this as an extra choice, never the default, and says that it gives up the return window.

5. Every firm sees its risk before it signs. For a sealed box the app shows the exact amount it would pay if the inside is broken and nobody can say when. Opening the box together takes that to zero.

### The AI, from the first photo to the last

![The AI photo check marks two places on the saucer that changed between two photos](docs/images/ai.jpg)

*Practice mode, with a sample photo. The crack is drawn on.*

A small vision model lines up two photos, says whether they show a different item, and marks the areas that changed. It works at three moments:

- **Before anyone signs.** Blurred, dark and reused photos get a warning. If the photo shows a change but the scan says nothing changed, both sides see that too.
- **When something is wrong.** The new photo is compared with the last one from an earlier handover.
- **Afterwards, as a detective.** It walks through every photo of the order, finds the first one that changed, and names who had the item in between.

- **It runs on the user's own device.** There is no server, API key or fee per check, and photos are never uploaded.
- **Anyone can check it.** The report names the exact model by its hash, and the report's own hash goes on the chain with the claim. **Save case file** moves the photos to a juror's device in a file locked with a passphrase. There, every item is checked against its fingerprint on the chain, and the same model can be run again.
- **It never decides who pays.** It is evidence for the jurors.

It marks areas that changed. It is not a trained damage detector, and it can miss small cracks. The sample photos in the app have their damage drawn on.

It compares photos of the item, not of the box. We tested it on 15 sides of real parcels from the [TAMPAR](https://github.com/a-nau/tampar) dataset. It found only 5 of 9 tampered sides and wrongly flagged 4 of 6 clean ones, so the app does not use it to judge tape or seals.

### A photo that shows when it was taken

Press **Prove this photo is new** in any photo step. The app shows a QR code made from the order, the step and the hash of the newest block. It did not exist until that block, so an old photo does not have it. On the testnet the code also opens on the other person's phone.

When the photo is added, the app reads the code and checks it against the chain. The code and the photo are part of the evidence hash that everyone signs. So the code gives the earliest time of the photo, and the block that records the handover gives the latest. If no code can be read, the app says that the time is not proven.

This does not stop somebody who edits a fresh code into an old picture. They would have to do that within minutes, and then sign for it.

### Surprise checks that no company can choose

Opening every box costs time, and letting a company choose which boxes to open invites cheating. So the chain picks. About once a day, the hash of a new block picks one parcel in five among those on the way, and the app asks for that box to be opened at the next handover. Nobody knows the block in advance, and a pick stays due until the box is opened, so waiting does not help. Anybody can repeat the draw later.

In our simulation of 300 orders, checking one handover in five raised the share of hidden damage paid by the firm that caused it from 34% to 48%. The contract does not force a check. The record shows whether it was done or skipped. To see one, open the practice case **A surprise check**.

### Why the split matters

A drop can break a phone and leave the seal whole. So blaming whoever sealed the box is unfair, and so is blaming whoever held it last. A courier who signs for a sealed box and says "looks fine" has not seen inside. We record what each person could actually see. When damage is certain but its source is not, a firm that breaks more parcels carries more of each unexplained loss. No one has to prove a single case for a careless firm to pay more over time.

This has a cost, and we state it openly: **in a case with no clue, honest firms pay a share too.** They can avoid it by opening the box at handover, which clears everyone before them.

## Why not a normal database?

The seller, warehouse, courier and buyer each gain by changing the record, and the platform is not neutral because its own warehouse may be at fault. Whoever hosts the database can edit it, and also holds the money. Here:

- no one can change a scan after three keys have signed it;
- the bonds are already locked, so a ruling pays out without anyone's approval;
- the contract has no owner, no admin key and no upgrade path.

## Linking the item to the chain

Each item carries an NFC chip that holds its own private key, such as the [Arx HaLo](https://arx-docs.vercel.app/HaLo/overview), whose key is designed never to leave the chip. The chip signs every handover, so a copied QR code or cloned label fails. In the app, press **Try it with a copied tag** to see it rejected.

**In this prototype the chip is simulated** by a key in the browser.

### Connecting a company's own software

A company needs no account and no API key from us. It signs scans with its own key, and the contract checks the signature. [`scanner.js`](web/src/examples/scanner.js) is a short working example. **Dashboard**, then **Connect your own scanners**, runs that same file against the contract in the browser, and a test runs it too. No company uses it yet.

### Couriers who should not hold money

A delivery worker should not need a wallet or 115% of the price. [`InsuredCourier.sol`](contracts/src/InsuredCourier.sol) is a courier account with two keys: an insurer posts the bond, and the worker signs scans with a passkey, which is a fingerprint, face or PIN on their own phone. The escrow accepts it as it is, through ERC-1271. To try it, open the **Courier** page and press **Turn on fingerprint signing**. The next item that is listed goes to that account. In the demo your test account plays the insurer. We would start with phones and laptops, where one loss costs more than the cover.

| If this lies | What happens |
|---|---|
| One party signs a false condition | The other must sign the same scan, and a receiver who accepts false "Perfect" takes on the damage |
| Giver and receiver lie together | They can only move visible damage between themselves. A holder who passed the item on as they received it is not charged for it |
| The chip is moved to another item | The chain cannot see this. It needs a tamper-evident mount, and the weight check catches crude swaps |
| Two of three drawn jurors are bribed | They can give a false verdict. Random draws and bonds raise the cost but do not remove the risk |

## How the same rules help the other three tracks

Two short practice cases show this with the same contract: **A fake at the warehouse** and **Another seller's unit**.

- **Counterfeits:** the item passport shows which seller first registered the chip, and every owner since. It proves origin, not that the first seller was honest. If the warehouse opens the box at intake and finds a fake, both sign that, the seller is paid nothing and the buyer is refunded.
- **Every item has a page.** On the testnet, a QR label opens the item's history on any phone. The label is only a link and can be copied. The chip is what proves the item.
- **Commingling:** a fake or a mixed-up unit is a dispute like any other, with the same suspects and the same bonds. Each unit belongs to one seller and can be in one order at a time, so stock is never interchangeable. If the courier opens the box at pickup and finds the wrong unit, the warehouse pays the seller in full.
- **Payouts:** 90% at an opened delivery or 50% at a sealed one, safely, because the seller's bond covers a full refund. The delivery step shows the exact amount.

- **Serial numbers:** whoever packs the item can write down its serial number or IMEI. Whoever opens the box later types the one they see, and the app says at once if they differ. Only a salted hash of it goes on the chain, together with the photo and the note.
- **What a parcel could lose:** the dashboard turns the contract's own risk rates into an expected loss in rupees for a chosen warehouse and courier. It is an estimate from sample data, not an insurance quote.

A person finds the fake or the wrong unit, not the chain. The chain records who signed for it and moves the money. If nobody opens the box, it is found later, jurors confirm it, and the shared split may apply. If the giver will not sign what the receiver sees, the receiver should not take the item.

A returned item keeps its worst signed condition, so it can never be listed as new again.

## Run it

Needs Node 22 and [Foundry](https://getfoundry.sh).

```bash
npm install
npm run test:contracts   # 68 Foundry tests, six of them fuzz tests
npm run test:web         # the app's client on the in-page chain, and the AI photo check
npm run dev              # open the printed address
```

`npm run build:contracts` recompiles the contract and refreshes the files the app uses.

### Deploy to Sepolia

**Sepolia testnet** opens a page with the finished orders, which need no account. To run your own, press **Make a test account**. The app makes a throwaway account in your browser, links to faucets, deploys the contract and publishes its source to Sourcify. No private key goes into a file or a terminal.

## Repository

```
contracts/src/CustodyEscrow.sol   orders, handovers, disputes, payouts
contracts/src/JuryPool.sol        juror bonds and the random draw
contracts/src/TrackRecord.sol     blame per parcel, used to split unexplained losses
contracts/src/ItemRegistry.sol    item passports
contracts/src/Vault.sol           balances and withdrawals
contracts/src/InsuredCourier.sol  optional courier account: insurer's bond, worker's passkey
contracts/test/                   Foundry tests
web/src/chain/                    client, network, in-page chain, passkeys, private evidence
web/src/ai/                       photo check: model, alignment, comparison
web/src/scene/                    the 3D parcel
web/src/ui/                       the app
docs/ARCHITECTURE.md              design, money flow, security, privacy, cost, limits
```

## Limits

This is an unaudited prototype for test money only. Known limits are listed in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#limits).

MIT licence. The vision model is Google's MobileNet v1 (Apache 2.0), and the sample photos are CC0. See the NOTICE files in `web/public`.
