// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @dev The four people who can physically hold the item, plus two verdicts that name no one:
///      `None` means there is no new damage, and `Unknown` means there is, but not by whom.
enum Party {
    Seller,
    Warehouse,
    Courier,
    Buyer,
    None,
    Unknown
}

/// @dev Worse conditions have higher values, and an item can never improve.
enum Condition {
    Perfect,
    Worn,
    Damaged,
    Lost // destroyed, swapped or missing
}

enum Status {
    None,
    Listed, // seller is bonded, no buyer yet
    Outbound, // paid, travelling to the buyer
    Delivered, // with the buyer, return window open
    Returning, // travelling back to the seller
    Returned, // with the seller, inspection window open
    Disputed, // clock frozen, jurors deciding
    Settled,
    Cancelled
}

struct Order {
    address seller;
    uint96 price;
    address buyer;
    uint40 deadline; // the current step must finish by this time
    uint32 returnWindow;
    Status status;
    uint8 nextLeg; // 0..5, index of the next handover
    address warehouse;
    uint32 legTimeout;
    Condition condition; // last condition both sides signed, or the jury set
    Condition startCondition; // condition when listed
    uint16 advanceBps; // share of the price the seller was paid at delivery
    uint40 listedBlock; // lets a client find this order's events without an indexer
    address courier;
    address tag; // address of the key inside the item's NFC chip
    uint8 suspects; // bitmask: everyone who held the item since someone last looked inside
    Party clue; // whose hands it was in when the seal broke or the weight changed, or None
    uint32 weightGrams; // reference weight since the box was last opened
    uint16[4] liabilityBps; // share of the price each party has caused in damage
    uint8[4] feeHits; // jury fees this party has already repaid from its bond
}

struct Dispute {
    address claimant;
    uint40 drawBlock; // the jury is drawn from this block's hash
    uint40 juryDeadline;
    uint8 round;
    uint8 claimedBy; // bitmask: each party can open one dispute per order
    Status resumeStatus;
    uint40 remaining; // seconds left on the frozen clock
    uint40 poolSize; // jurors who had joined by the time the draw block was fixed
    address[3] jurors;
}

/// @dev What the giver and receiver could actually check. A sealed box hides its contents, so
///      `condition` describes the contents only if `opened` is true, and otherwise the outside.
struct Scan {
    Condition condition;
    bool sealIntact; // the seal had not been broken when the item arrived
    bool opened; // the box was opened and the item inspected during this handover
    uint32 weightGrams;
    bytes32 evidence; // salted hash of the photos and notes
}

/// @dev All three sign the same `Handover` message.
struct HandoverSigs {
    bytes giver;
    bytes receiver;
    bytes tag;
}

/// @dev What two of the three drawn jurors must sign, word for word.
struct Verdict {
    Party liable; // who caused the damage the record misses, or None, or Unknown
    Condition condition; // the item's real condition; unchanged if `liable` is None
    bool completeHandover; // the next receiver was offered the item and wrongly refused it
    bytes32 reason; // hash of the written reasoning, which stays off-chain
}
