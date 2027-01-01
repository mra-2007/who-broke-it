# Demo video script, about 4 minutes

Record the browser at 1280 by 800 or larger. Use the **Sepolia testnet** tab for the first case, so that judges see real transactions. You can cut the 12-second waits while editing.

| Time | On screen | Say |
|---|---|---|
| 0:00 | Home page | "In Hyderabad, a buyer paid 69 thousand rupees for a new laptop and got a used one. The courier had refused an open-box check. After the return was picked up, the refund was refused. A consumer commission had to order it. Nobody had a signed record of what was in the box, or when it changed." |
| 0:25 | Home page, scroll slowly until the parcel breaks | "Who broke it? is an escrow that follows the parcel. Everyone who touches it puts up a bond and signs what they see." |
| 0:32 | The five role pictures on the home page | "Seller, warehouse, courier, buyer and jury each have their own page. Their key is their sign-in, so no company keeps a list of users." |
| 0:38 | Sepolia, open **Broken inside a sealed box** | "The buyer's money is in the contract. Each handover needs three signatures: the giver, the receiver, and a chip in the item. The chip is simulated here." |
| 0:55 | Press **Try it with a copied tag** | "A copied label does not work. Only the real chip can sign." |
| 1:05 | Three handovers | "Everyone signs that the outside looks perfect. The box is sealed, so we do not pretend they saw inside. At delivery the contract releases half. If the buyer and courier had opened it together, it would be 90%." |
| 1:25 | The large rupee amount above the signatures, at the courier pickup (film it between the handovers) | "Before signing, each firm sees what a sealed box could cost it. Opening the box together takes that to zero." |
| 1:35 | Report, draw, verdict, then **Find where it broke** | "The buyer opens it, and the saucer is cracked. An AI check on the buyer's own device lines up the photo with the one taken before sealing, and marks what changed. The photos are not uploaded. Only the report's fingerprint goes on the chain, so any juror can run the same model and check it. The AI detective goes through all the photos and shows the step where it changed. Three jurors are drawn at random. They agree the damage is real, but there is no clue who did it." |
| 2:00 | Close and pay | "So the contract splits the loss, and the buyer is made whole. These three firms are new, so they pay the same." |
| 2:07 | Home page, **No clue? Careless firms pay more**, drag the courier's slider up | "With a track record it changes. A firm that breaks more parcels pays more of every unexplained loss." |
| 2:15 | Click a **Transaction** link | "This is all on Sepolia." If you have time, scan the item's QR label with a phone and show its history page. |
| 2:25 | Practice, **A brick in the return** | "It protects sellers too. This buyer sends back a brick. The scale shows the box is 510 grams lighter at the buyer's door, so the clue points to the buyer. The courier and warehouse are cleared." |
| 2:50 | Practice, **Another seller's unit** (optional) | "The same rules answer for mixed stock and fakes. The courier opens the box, and the serial number is not the one that was packed. The warehouse pays." |
| 2:53 | **Seller** page, **Prove this photo is new**, then **Simulate it** (optional) | "Could someone use an old photo? This code is made from the newest block, so an old photo does not have it. Here we draw it onto a sample photo." |
| 2:55 | **Courier** page, press **Turn on fingerprint signing** (optional) | "A delivery worker should not need a wallet. They sign with a fingerprint, and an insurer pays the deposit." |
| 3:00 | **Try to cheat**, press three tricks | "Now I run the company. In an ordinary database I can edit anything. Here I forge a signature, take the deposit back and bribe a juror, and the contract blocks each one. Under each trick you see what was sent, and which rule stopped it. An honest handover goes straight through." |
| 3:17 | **Dashboard**, press **Routes** (optional) | "For a company, the signatures add up. This is sample data. It shows which courier, warehouse or route loses the most money." |
| 3:25 | Architecture diagram | "One contract holds the bonds, the jury pool, track records and item passports. It has no owner and no admin key. Photos stay on the device, and only a salted hash goes on chain." |
| 3:40 | Limits in the docs | "It has limits. Jurors can be bribed, and an honest firm can pay a small share when there is no clue. We chose that over inventing a culprit." |
| 3:50 | Home page | "When a return goes wrong, no company should be the judge of its own warehouse." |
