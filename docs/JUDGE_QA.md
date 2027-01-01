# Questions judges may ask

**Would a normal database do this?** Only if everyone trusted its host. The platform hosts it and holds the money, and it often runs the warehouse too, so it is often both judge and suspect. A shared database also cannot make anyone pay. Here the money is locked before the damage happens.

**Why not signed logs, or Git?** They prove who signed what. They cannot hold a deposit or pay anyone, so someone still has to be trusted with the money.

**Why not a bank or a neutral company?** It could work, if every side trusted it and it stayed available. Here nobody has to be trusted with the money. You can test that on the **Try to cheat** page.

**Where are the logins?** Each role has its own page, and its key is the sign-in. No company keeps a list of users. In this demo one browser holds every role's key, so that one person can show all sides. In real use each person keeps their own.

**What if the scanner lies?** Every scan needs the giver, the receiver and the chip. A receiver who signs a false "Perfect" takes on the damage. Two liars together can only move visible damage between themselves.

**What if the chip is moved to a fake?** The chain cannot detect that. It needs a chip mounted so that removal breaks it. The weight check catches crude swaps.

**Is it fair to charge an honest courier for damage it did not cause?** Only when damage is proven, no clue exists, and it held a sealed box without opening it. Its share falls as its record improves. The alternatives are to charge the buyer, or to pick someone without evidence.

**What if the buyer breaks it and lies?** If the box was opened together at the door, everyone before the buyer is clear, and the buyer is the only suspect. If it was delivered sealed, the contract cannot tell a lying buyer from an honest one, and the firms may share the loss. So costly items should only be handed over opened. The app shows each firm that risk in rupees before it signs.

**Who can afford a 115% deposit?** Not a delivery worker, and not a small seller on every order. An insurer or a logistics firm should post it. The app has a courier account where the insurer's money is the bond and the worker signs with a passkey, which is a fingerprint, face or PIN. It is a separate small contract, and the escrow did not need to change for it. In the demo your own test account plays the insurer. We would start with phones and laptops.

**Do sellers really get paid earlier?** Only partly. The contract releases 50% or 90% at delivery, but the seller's own bond stays locked until the order closes. It helps when an insurer posts the bond, or when the buyer closes the order at the door. A next step is a smaller bond for a seller who waits for the full payment.

**What if a firm hides the evidence?** Each photo and note leaves a fingerprint on the chain. If somebody will not show the original, the jurors see that it is missing.

**Do track records treat a cup and a laptop the same?** Today, yes. They count parcels, not value. Weighing them by value is a next step.

**How would Amazon or a courier connect to this?** They need no API key from us. Each company signs scans with its own key, and its software can send them straight to the contract. Our example code does this and runs in the app. Ready-made connectors for their systems are a next step.

**Who decides which boxes are opened?** Nobody. The hash of a new block picks about one parcel in five each day, and anyone can repeat the draw. The contract does not force the check, but the record shows if it was skipped. In our simulation, checking one handover in five raised what the firm at fault pays from 34% to 48% of hidden damage.

**What about fakes and mixed stock?** Somebody has to open the box and see it. Then the chain records who signed for it and moves the money. Two short practice cases show it.

**Can a bad firm start again under a new address?** Yes, but a new address starts with a 2% assumed loss rate, so it gains only down to that level, and loses any good history.

**Can the seller take the early payment and run?** No. The seller's bond is larger than the price and stays locked until the order closes.

**Can the claimant choose the jury?** No. The draw uses the hash of a block that comes after the claim, and only jurors who joined before the claim can be drawn. Our first version missed the second rule. Our own security review showed that somebody could wait for the hash, then add fake jurors until two were drawn. We fixed it, added the attack as a test, and deployed again. Fakes who joined before the claim are still possible, which is why a juror needs a bond. If nobody draws within 256 blocks, about 50 minutes, a new block is picked, so anyone may draw and the app does it at once. A block proposer has slight influence, so production should use a verifiable random function.

**Why would jurors be honest?** They earn a fee only by agreeing with another drawn juror. That is not a full guarantee. Two bribed jurors out of three can pass a false verdict, and bigger juries for bigger orders are the next step.

**What stops a buyer from never signing for a delivery?** The courier disputes, and the jury can complete the handover.

**Who pays the gas?** Anyone can relay a handover, so the platform or a relayer can pay. Workers only sign. That includes closing an order, which needs one signature from the person who has the item.

**How is this different from "the last person to accept is liable"?** That rule charges a courier for something inside a sealed box that they could not have seen. We record what each person could see, use the seal and weight as clues, and split by track record when there are none.

**What does the AI do, and why trust it?** It compares two photos and marks what changed. You do not have to trust it: the model is public and named by its hash, the report is fixed on the chain, and anyone with the photos can run it again. It never moves money.

**Can the AI and the contract disagree about who is a suspect?** Yes. The detective reads photos, and the contract trusts only signed scans. If a photo clears somebody whom the contract still counts, the jury can see it and name the person responsible.

**How accurate is the AI?** We do not claim an accuracy figure. It is good at "this is a different item". It often misses small damage, and a different camera angle can look like damage. So the app shows the earlier photo to match, and people decide.

**What does the AI cost?** Nothing per check. It is a 3.3 MB download that runs on the user's device.

**Is the dashboard real?** The page works, but its 1,200 parcels are made up, and the page says so. Losses with no clue are split with the same formula as the contract. Only the last section reads the connected contract. A real one would need a company's own order data, such as routes and prices in rupees.

**Why would a company pay for this?** It is not ready for production. It would first need a link to courier scanner apps, rupee payments through a regulated partner, pooled insurance in place of a deposit for every parcel, an audit and legal review. We would start with phone and laptop sellers, their couriers and an insurer.

**What stops an old photo?** A code made from the newest block can be put in the picture. The app checks it against the chain. Together with the block that records the handover, it gives the earliest and latest time of the photo. Editing a fresh code into an old picture is still possible. We say so, and the person who signs for it answers for it.

**Why does the AI not check the seal?** We tried it on real parcel photos. It missed 4 of 9 tampered sides and wrongly flagged 4 of 6 clean ones. A warning that is often wrong would do harm right before a signature, so we left it out.

**Why not simply charge whoever sealed the box?** That fits a wrong item. It is unfair for breakage, because a drop can break the item and leave the seal whole. Then the seller would pay for the courier's drop.

**Isn't a split just guessing?** It does not say who did it. It shares a loss that nobody can explain, by a rule everyone accepted first. A firm that does not want the risk can open the box.

**Why put every handover on the chain?** Signed receipts kept off the chain would be cheaper, and that is the best next saving. We store them so that nobody has to keep a receipt safe or show it in time.
