// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {JuryPool} from "./JuryPool.sol";
import {ItemRegistry} from "./ItemRegistry.sol";
import {TrackRecord} from "./TrackRecord.sol";
import {Party, Condition, Status, Order, Dispute, HandoverSigs, Scan, Verdict} from "./Types.sol";

/// @title CustodyEscrow
/// @notice Escrow for a sale that follows the item through every pair of hands.
///
///         Damage people can see: whoever held the item when its condition got worse pays. At
///         each handover the giver, the receiver and the item's NFC chip sign the same scan.
///
///         Damage hidden in a sealed box: nobody can fairly sign for what they could not see, so
///         each scan also records the seal, the weight and whether the box was opened. Three
///         randomly drawn, bonded jurors confirm the damage. If they cannot say who did it, the
///         contract takes everyone who held the box since it was last opened. A broken seal or a
///         changed weight points to one of them; otherwise they split the loss by track record.
///
///         There is no owner, no admin key and no upgrade path.
contract CustodyEscrow is JuryPool, ItemRegistry, TrackRecord, EIP712 {
    uint256 internal constant BPS = 10_000;
    /// @notice Share of the price the seller gets the moment an item arrives undamaged. Proof
    ///         unlocks money: much more if the buyer and courier opened the box and signed for it.
    uint16 public constant ADVANCE_SEALED_BPS = 5_000;
    uint16 public constant ADVANCE_OPENED_BPS = 9_000;
    /// @notice Jury fee as a share of the price, paid up front by whoever disputes.
    uint256 public constant JURY_FEE_BPS = 500;
    /// @dev Four parties can each dispute once, and nobody repays their own fee.
    uint256 internal constant MAX_FEE_HITS = 3;
    /// @dev Scales disagree a little, so only a change above 3% counts as a clue.
    uint256 internal constant WEIGHT_TOLERANCE_BPS = 300;
    uint8 internal constant DELIVERY_LEG = 2;
    uint8 internal constant LAST_LEG = 5;

    bytes32 public constant REGISTER_TYPEHASH = keccak256("Register(address owner)");
    bytes32 public constant HANDOVER_TYPEHASH = keccak256(
        "Handover(uint256 orderId,uint8 leg,uint8 condition,bool sealIntact,bool opened,uint32 weightGrams,bytes32 evidence)"
    );
    bytes32 public constant CLOSE_TYPEHASH =
        keccak256("Close(uint256 orderId,uint8 nextLeg,uint8 round,uint8 condition)");
    bytes32 public constant VERDICT_TYPEHASH = keccak256(
        "Verdict(uint256 orderId,uint8 round,uint8 liable,uint8 condition,bool completeHandover,bytes32 reason)"
    );

    /// @notice How long jurors have before the signed record simply stands.
    uint40 public immutable juryWindow;

    uint256 public orderCount;
    mapping(uint256 => Order) internal _orders;
    mapping(uint256 => Dispute) internal _disputes;

    event OrderListed(
        uint256 indexed orderId, address indexed seller, address warehouse, address courier, address tag, uint256 price
    );
    event OrderCancelled(uint256 indexed orderId);
    event OrderPaid(uint256 indexed orderId, address indexed buyer);
    event HandedOver(uint256 indexed orderId, uint8 indexed leg, Scan scan);
    event ClueFound(
        uint256 indexed orderId, Party indexed party, bool sealBroken, uint32 weightBefore, uint32 weightNow
    );
    event LiabilityAssigned(uint256 indexed orderId, Party indexed party, uint256 bps, bool byJury);
    event AdvancePaid(uint256 indexed orderId, uint256 amount);
    event DisputeOpened(uint256 indexed orderId, uint8 round, address indexed claimant, bytes32 evidence);
    event JuryDrawn(uint256 indexed orderId, uint8 round, address[3] jurors);
    event DisputeResolved(uint256 indexed orderId, uint8 round, Verdict verdict);
    event DisputeExpired(uint256 indexed orderId, uint8 round);
    event OrderSettled(uint256 indexed orderId, bool buyerKeptItem, uint256[4] paidByParty);

    error WrongStatus(Status status);
    error BadTerms();
    error WrongPayment(uint256 expected);
    error NotAllowed();
    error BadSignature(address expected);
    error ConditionCannotImprove();
    error TooEarly();
    error TooLate();
    error AlreadyClaimed();
    error JuryAlreadyDrawn();
    error BadVerdict();
    error NoQuorum();

    constructor(uint256 jurorBond_, uint40 juryWindow_) JuryPool(jurorBond_) EIP712("WhoBrokeIt", "1") {
        juryWindow = juryWindow_;
    }

    // ------------------------------------------------------------------ sale

    /// @notice Offer an item for sale. Locks the seller's bond.
    /// @dev Naming a warehouse and courier does not bind them. Each one is bound, and
    ///      bonded, only when they sign to receive the item.
    /// @param tagSig the chip's signature over `Register(owner)`. It is needed only the first time
    ///        an item is listed, and stops anybody registering a chip they do not have in hand.
    function list(
        address warehouse,
        address courier,
        address tag,
        uint96 price,
        uint32 returnWindow,
        uint32 legTimeout,
        bytes calldata tagSig
    ) external returns (uint256 orderId) {
        if (
            price < BPS || tag == address(0) || warehouse == address(0) || courier == address(0) || warehouse == courier
                || msg.sender == warehouse || msg.sender == courier || returnWindow == 0 || legTimeout == 0
        ) revert BadTerms();

        if (_passports[tag].owner == address(0)) {
            _checkTag(tag, registerDigest(msg.sender), tagSig);
            _register(tag, msg.sender);
        }

        orderId = ++orderCount;
        Order storage o = _orders[orderId];
        o.seller = msg.sender;
        o.warehouse = warehouse;
        o.courier = courier;
        o.tag = tag;
        o.price = price;
        o.returnWindow = returnWindow;
        o.legTimeout = legTimeout;
        o.condition = _openItem(tag, msg.sender, orderId);
        o.startCondition = o.condition;
        o.suspects = uint8(1 << uint8(Party.Seller));
        o.clue = Party.None;
        o.listedBlock = uint40(block.number);
        o.status = Status.Listed;
        _lock(msg.sender, bondFor(price));
        emit OrderListed(orderId, msg.sender, warehouse, courier, tag, price);
    }

    function cancel(uint256 orderId) external {
        Order storage o = _orders[orderId];
        _requireStatus(o, Status.Listed);
        if (msg.sender != o.seller) revert NotAllowed();
        o.status = Status.Cancelled;
        _closeItem(o.tag, o.condition, o.seller, false);
        _release(o.seller, bondFor(o.price), 0);
        emit OrderCancelled(orderId);
    }

    function buy(uint256 orderId) external payable {
        Order storage o = _orders[orderId];
        _requireStatus(o, Status.Listed);
        if (msg.value != o.price) revert WrongPayment(o.price);
        if (msg.sender == o.seller || msg.sender == o.warehouse || msg.sender == o.courier) revert NotAllowed();
        o.buyer = msg.sender;
        o.status = Status.Outbound;
        o.deadline = uint40(block.timestamp) + o.legTimeout;
        emit OrderPaid(orderId, msg.sender);
    }

    // -------------------------------------------------------------- custody

    /// @notice Record one handover. Anyone may submit it, because the signatures are what count,
    ///         so drivers and warehouse staff never need to hold gas.
    function handover(uint256 orderId, Scan calldata scan, HandoverSigs calldata sigs) external {
        Order storage o = _orders[orderId];
        Status s = o.status;
        if (s != Status.Outbound && s != Status.Delivered && s != Status.Returning) revert WrongStatus(s);
        // A late scan is still welcome on the road, but a closed return window stays closed.
        if (s == Status.Delivered && block.timestamp > o.deadline) revert TooLate();
        if (scan.condition < o.condition) revert ConditionCannotImprove();

        uint8 leg = o.nextLeg;
        (Party giver, Party receiver) = route(leg);
        bytes32 digest = handoverDigest(orderId, leg, scan);
        _checkSig(_account(o, giver), digest, sigs.giver);
        _checkSig(_account(o, receiver), digest, sigs.receiver);
        _checkTag(o.tag, digest, sigs.tag);

        // The warehouse and the courier post their bond the first time they accept the item.
        if (leg < DELIVERY_LEG) _lock(_account(o, receiver), bondFor(o.price));

        _worsen(orderId, o, giver, scan.condition, false);
        _track(orderId, o, giver, receiver, scan);
        _moveOn(orderId, o, scan.opened);
        emit HandedOver(orderId, leg, scan);
    }

    /// @notice Pay everybody. Anyone may call it once the clock has run out. Whoever has the item
    ///         at the end may skip the wait: the buyer after delivery, the seller after a return.
    /// @dev If the clock ran out on the road, the current holder never passed the item on, so it
    ///      counts as lost in their hands.
    function settle(uint256 orderId) external {
        Order storage o = _orders[orderId];
        Status s = o.status;
        bool expired = block.timestamp > o.deadline;

        if (s == Status.Delivered) {
            if (!expired && msg.sender != o.buyer) revert TooEarly();
        } else if (s == Status.Returned) {
            if (!expired && msg.sender != o.seller) revert TooEarly();
        } else if (s == Status.Outbound || s == Status.Returning) {
            if (!expired) revert TooEarly();
            // A seller who never shipped still has the item, so nothing was lost.
            if (o.nextLeg > 0) {
                (Party holder,) = route(o.nextLeg);
                _worsen(orderId, o, holder, Condition.Lost, false);
            }
        } else {
            revert WrongStatus(s);
        }
        _payOut(orderId, o, s == Status.Delivered);
    }

    /// @notice Close an order with a signature from the person who has the item: the buyer after
    ///         delivery, or the seller after a return. Anyone may submit it, so neither needs gas.
    ///         Sent together with an opened delivery, it pays the seller in full at the door.
    /// @dev The signature covers the step, the dispute round and the condition, so a later handover,
    ///      a report or new damage cancels it.
    function settleWithSig(uint256 orderId, bytes calldata sig) external {
        Order storage o = _orders[orderId];
        Status s = o.status;
        if (s != Status.Delivered && s != Status.Returned) revert WrongStatus(s);
        bool buyerKeeps = s == Status.Delivered;
        bytes32 digest = closeDigest(orderId, o.nextLeg, _disputes[orderId].round, o.condition);
        _checkSig(buyerKeeps ? o.buyer : o.seller, digest, sig);
        _payOut(orderId, o, buyerKeeps);
    }

    // ------------------------------------------------------------- disputes

    /// @notice Claim there is damage the signed record misses, or that someone refuses to sign.
    ///         Freezes the clock. Each party can do this once per order.
    function openDispute(uint256 orderId, bytes32 evidence) external payable {
        Order storage o = _orders[orderId];
        Status s = o.status;
        if (s != Status.Outbound && s != Status.Delivered && s != Status.Returning && s != Status.Returned) {
            revert WrongStatus(s);
        }
        if (block.timestamp > o.deadline) revert TooLate();
        Party p = _partyOf(o, msg.sender);
        if (p == Party.None) revert NotAllowed();
        uint256 fee = juryFee(o.price);
        if (msg.value != fee) revert WrongPayment(fee);

        Dispute storage d = _disputes[orderId];
        uint8 mask = uint8(1 << uint8(p));
        if (d.claimedBy & mask != 0) revert AlreadyClaimed();
        d.claimedBy |= mask;
        d.claimant = msg.sender;
        d.round += 1;
        d.resumeStatus = s;
        d.remaining = o.deadline - uint40(block.timestamp);
        d.juryDeadline = uint40(block.timestamp) + juryWindow;
        d.drawBlock = uint40(block.number) + 1;
        d.poolSize = _awaitDraw();
        delete d.jurors;
        o.status = Status.Disputed;
        emit DisputeOpened(orderId, d.round, msg.sender, evidence);
    }

    /// @notice Draw three jurors. The seed is the hash of a block that did not exist when the
    ///         dispute was opened, and only jurors from before that moment can be drawn, so nobody can
    ///         shop for a friendly jury or add fake jurors once the seed is known.
    function drawJury(uint256 orderId) external {
        Order storage o = _orders[orderId];
        _requireStatus(o, Status.Disputed);
        Dispute storage d = _disputes[orderId];
        if (d.jurors[0] != address(0)) revert JuryAlreadyDrawn();
        if (block.number <= d.drawBlock) revert TooEarly();
        bytes32 blockSeed = blockhash(d.drawBlock);
        if (blockSeed == bytes32(0)) {
            // Older than 256 blocks, so the hash is gone. Pick a new future block.
            d.drawBlock = uint40(block.number) + 1;
            d.poolSize = uint40(_pool.length);
            return;
        }
        address[4] memory parties = [o.seller, o.warehouse, o.courier, o.buyer];
        d.jurors = _draw(keccak256(abi.encode(blockSeed, orderId, d.round)), parties, d.poolSize);
        _endWait();
        emit JuryDrawn(orderId, d.round, d.jurors);
    }

    /// @notice Submit matching verdicts signed by at least two of the three drawn jurors.
    ///         Votes are signed off-chain, so jurors pay no gas.
    /// @dev Jurors can also complete a handover the receiver wrongly refuses to sign. Without that,
    ///      a buyer could ruin a courier by never answering the door. It is limited to receivers
    ///      who are already part of the deal: a refusal before accepting any bond is legitimate.
    function resolveDispute(uint256 orderId, Verdict calldata v, address[] calldata signers, bytes[] calldata sigs)
        external
    {
        Order storage o = _orders[orderId];
        _requireStatus(o, Status.Disputed);
        Dispute storage d = _disputes[orderId];
        if (block.timestamp > d.juryDeadline) revert TooLate();
        if (v.liable == Party.None) {
            if (v.condition != o.condition) revert BadVerdict();
        } else if (v.condition <= o.condition || (v.liable != Party.Unknown && !_hasHeld(o, v.liable))) {
            revert BadVerdict();
        }
        if (v.completeHandover && (o.nextLeg < DELIVERY_LEG || d.resumeStatus == Status.Returned)) {
            revert BadVerdict();
        }
        _payJurors(o, d, verdictDigest(orderId, d.round, v), signers, sigs);

        if (v.liable != Party.None) {
            // Read the shares before blame from this verdict changes them.
            Party loser = v.liable == Party.Unknown
                ? _split(orderId, o, v.condition)
                : _worsen(orderId, o, v.liable, v.condition, true);
            _repayFee(o, d.claimant, loser);
        }
        _resume(o, d);
        if (v.completeHandover) {
            // Whoever refused has the item from here on, so they are answerable for what is inside.
            (, Party receiver) = route(o.nextLeg);
            o.suspects |= uint8(1 << uint8(receiver));
            _moveOn(orderId, o, false);
        }
        emit DisputeResolved(orderId, d.round, v);
    }

    /// @notice If the jurors never answer, the signed record stands and the fee goes back.
    function expireDispute(uint256 orderId) external {
        Order storage o = _orders[orderId];
        _requireStatus(o, Status.Disputed);
        Dispute storage d = _disputes[orderId];
        if (block.timestamp <= d.juryDeadline) revert TooEarly();
        if (d.jurors[0] == address(0)) _endWait();
        _credit(d.claimant, juryFee(o.price));
        _resume(o, d);
        emit DisputeExpired(orderId, d.round);
    }

    // ---------------------------------------------------------------- views

    function getOrder(uint256 orderId) external view returns (Order memory) {
        return _orders[orderId];
    }

    function getDispute(uint256 orderId) external view returns (Dispute memory) {
        return _disputes[orderId];
    }

    /// @notice The fixed route: seller, warehouse, courier, buyer, and back the same way.
    function route(uint8 leg) public pure returns (Party giver, Party receiver) {
        if (leg == 0) return (Party.Seller, Party.Warehouse);
        if (leg == 1) return (Party.Warehouse, Party.Courier);
        if (leg == 2) return (Party.Courier, Party.Buyer);
        if (leg == 3) return (Party.Buyer, Party.Courier);
        if (leg == 4) return (Party.Courier, Party.Warehouse);
        return (Party.Warehouse, Party.Seller);
    }

    /// @notice Share of the price that is lost at each condition.
    function lossBps(Condition c) public pure returns (uint16) {
        if (c == Condition.Perfect) return 0;
        if (c == Condition.Worn) return 2_000;
        if (c == Condition.Damaged) return 6_000;
        return 10_000;
    }

    function juryFee(uint256 price) public pure returns (uint256) {
        return price * JURY_FEE_BPS / BPS;
    }

    /// @notice Enough to cover the full price and every jury fee the party could owe.
    function bondFor(uint256 price) public pure returns (uint256) {
        return price + MAX_FEE_HITS * juryFee(price);
    }

    function registerDigest(address owner) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(REGISTER_TYPEHASH, owner)));
    }

    function handoverDigest(uint256 orderId, uint8 leg, Scan calldata scan) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    HANDOVER_TYPEHASH,
                    orderId,
                    leg,
                    scan.condition,
                    scan.sealIntact,
                    scan.opened,
                    scan.weightGrams,
                    scan.evidence
                )
            )
        );
    }

    /// @notice How a loss would be split right now if the jury confirms it but cannot name anyone.
    ///         Shares are in basis points of the loss.
    /// @dev The buyer is only ever charged on a direct clue. Buyers have no bond and no record.
    function unknownShares(uint256 orderId) public view returns (uint16[4] memory shares) {
        Order storage o = _orders[orderId];
        if (o.clue != Party.None) {
            shares[uint8(o.clue)] = uint16(BPS);
            return shares;
        }
        uint256[3] memory risk;
        uint256 sum;
        uint256 last;
        for (uint256 i; i < 3; ++i) {
            if (o.suspects & (1 << i) == 0) continue;
            risk[i] = riskOf(_account(o, Party(i)));
            sum += risk[i];
            last = i;
        }
        if (sum == 0) return shares;
        uint256 given;
        for (uint256 i; i < 3; ++i) {
            if (risk[i] == 0) continue;
            shares[i] = uint16(i == last ? BPS - given : BPS * risk[i] / sum);
            given += shares[i];
        }
    }

    function closeDigest(uint256 orderId, uint8 nextLeg, uint8 round, Condition condition)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(CLOSE_TYPEHASH, orderId, nextLeg, round, condition)));
    }

    function verdictDigest(uint256 orderId, uint8 round, Verdict calldata v) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(abi.encode(VERDICT_TYPEHASH, orderId, round, v.liable, v.condition, v.completeHandover, v.reason))
        );
    }

    // ------------------------------------------------------------- internal

    /// @dev The core rule. New damage belongs to `party`; damage already recorded stays put.
    function _worsen(uint256 orderId, Order storage o, Party party, Condition condition, bool byJury)
        internal
        returns (Party)
    {
        if (condition == o.condition) return party;
        _charge(orderId, o, party, _addedLoss(o, condition), ONE, byJury);
        o.condition = condition;
        return party;
    }

    /// @dev The jury confirmed the damage but not who did it. Returns whoever carries the most.
    function _split(uint256 orderId, Order storage o, Condition condition) internal returns (Party most) {
        uint16[4] memory shares = unknownShares(orderId);
        uint256 added = _addedLoss(o, condition);
        uint256 left = added;
        uint256 sharesLeft = BPS;
        for (uint256 i; i < 4; ++i) {
            if (shares[i] == 0) continue;
            sharesLeft -= shares[i];
            uint256 part = sharesLeft == 0 ? left : added * shares[i] / BPS;
            left -= part;
            _charge(orderId, o, Party(i), part, ONE * shares[i] / BPS, true);
            if (shares[i] > shares[uint8(most)]) most = Party(i);
        }
        // Only the buyer has held it since it was opened, so the jury has to name the buyer.
        if (sharesLeft != 0) revert BadVerdict();
        o.condition = condition;
    }

    /// @dev Measured against the value left at listing, so losing an already worn item still
    ///      costs its full price.
    function _addedLoss(Order storage o, Condition condition) internal view returns (uint256) {
        uint256 lost = uint256(lossBps(condition) - lossBps(o.condition));
        return lost * BPS / (BPS - lossBps(o.startCondition));
    }

    function _charge(uint256 orderId, Order storage o, Party party, uint256 bps, uint256 blame, bool byJury) internal {
        o.liabilityBps[uint8(party)] += uint16(bps);
        if (party != Party.Buyer) _addBlame(_account(o, party), blame);
        emit LiabilityAssigned(orderId, party, bps, byJury);
    }

    /// @dev Remembers who could have caused damage that nobody has seen yet.
    function _track(uint256 orderId, Order storage o, Party giver, Party receiver, Scan calldata scan) internal {
        uint8 bit = uint8(1 << uint8(receiver));
        if (scan.opened) {
            // Everyone agreed on the contents, so earlier holders are cleared.
            o.suspects = bit;
            o.clue = Party.None;
            o.weightGrams = scan.weightGrams;
            return;
        }
        o.suspects |= bit;
        uint256 before = o.weightGrams;
        if (before == 0) o.weightGrams = scan.weightGrams;
        uint256 change = before > scan.weightGrams ? before - scan.weightGrams : scan.weightGrams - before;
        bool moved = before != 0 && change * BPS > before * WEIGHT_TOLERANCE_BPS;
        // The first clue counts: later holders received a box that was already suspect.
        if ((!scan.sealIntact || moved) && o.clue == Party.None) {
            o.clue = giver;
            emit ClueFound(orderId, giver, !scan.sealIntact, uint32(before), scan.weightGrams);
        }
    }

    /// @dev The party at fault repays the claimant's fee from its bond. Buyers post no bond.
    function _repayFee(Order storage o, address claimant, Party loser) internal {
        address account = _account(o, loser);
        if (loser == Party.Buyer || account == claimant) return;
        uint256 fee = juryFee(o.price);
        o.feeHits[uint8(loser)] += 1;
        locked[account] -= fee;
        _credit(claimant, fee);
    }

    /// @dev The item is now with the next holder. Starts the clock for the next step.
    function _moveOn(uint256 orderId, Order storage o, bool opened) internal {
        uint8 leg = o.nextLeg;
        o.nextLeg = leg + 1;

        if (leg == DELIVERY_LEG) {
            o.status = Status.Delivered;
            o.deadline = uint40(block.timestamp) + o.returnWindow;
            if (o.liabilityBps[0] + o.liabilityBps[1] + o.liabilityBps[2] == 0) {
                // Safe to pay early: the seller's bond covers a full refund.
                o.advanceBps = opened ? ADVANCE_OPENED_BPS : ADVANCE_SEALED_BPS;
                uint256 amount = uint256(o.price) * o.advanceBps / BPS;
                _credit(o.seller, amount);
                emit AdvancePaid(orderId, amount);
            }
        } else {
            o.deadline = uint40(block.timestamp) + o.legTimeout;
            if (leg == LAST_LEG) o.status = Status.Returned;
            else if (leg > DELIVERY_LEG) o.status = Status.Returning;
        }
    }

    /// @dev Checks a quorum of drawn jurors signed the same verdict and splits the fee among them.
    function _payJurors(
        Order storage o,
        Dispute storage d,
        bytes32 digest,
        address[] calldata signers,
        bytes[] calldata sigs
    ) internal {
        uint256 n = signers.length;
        if (n < QUORUM || n > JURY_SIZE || sigs.length != n) revert NoQuorum();

        uint256 fee = juryFee(o.price);
        uint256 share = fee / n;
        address[3] memory jurors = d.jurors;
        for (uint256 i; i < n; ++i) {
            address juror = signers[i];
            if (juror == address(0) || !_contains3(jurors, juror)) revert NotJuror();
            for (uint256 j; j < i; ++j) {
                if (signers[j] == juror) revert NoQuorum();
            }
            _checkSig(juror, digest, sigs[i]);
            _credit(juror, i == 0 ? fee - share * (n - 1) : share);
        }
    }

    /// @dev Whoever ends up with the item is paid for its damage by whoever caused it.
    ///      Buyer kept it: the seller gets the price, and the buyer gets the compensation.
    ///      Item went back, or was lost: the buyer is refunded less any damage they caused, and
    ///      the seller gets the compensation.
    function _payOut(uint256 orderId, Order storage o, bool buyerKeeps) internal {
        o.status = Status.Settled;
        _closeItem(o.tag, o.condition, buyerKeeps ? o.buyer : o.seller, buyerKeeps);
        uint256 price = o.price;
        uint256 advance = price * o.advanceBps / BPS;
        Party owner = buyerKeeps ? Party.Buyer : Party.Seller;

        uint256[4] memory due;
        uint256 compensation;
        for (uint256 i; i < 4; ++i) {
            if (i == uint8(owner)) continue; // nobody pays themselves
            due[i] = price * o.liabilityBps[i] / BPS;
            compensation += due[i];
        }

        uint256 fee = juryFee(price);
        uint256 bond = bondFor(price);
        // On a refund the seller's bond gives back the advance.
        uint256 sellerCharge = due[uint8(Party.Seller)] + (buyerKeeps ? 0 : advance);
        _release(o.seller, bond - fee * o.feeHits[0], sellerCharge);
        if (o.nextLeg > 0) {
            _release(o.warehouse, bond - fee * o.feeHits[1], due[1]);
            _addHandled(o.seller);
            _addHandled(o.warehouse);
        }
        if (o.nextLeg > 1) {
            _release(o.courier, bond - fee * o.feeHits[2], due[2]);
            _addHandled(o.courier);
        }

        if (buyerKeeps) {
            _credit(o.seller, price - advance);
            _credit(o.buyer, compensation);
        } else {
            _credit(o.buyer, price - due[uint8(Party.Buyer)]);
            _credit(o.seller, compensation);
        }
        emit OrderSettled(orderId, buyerKeeps, due);
    }

    /// @dev Restart the frozen clock with at least one full step, so nobody is caught out.
    function _resume(Order storage o, Dispute storage d) internal {
        o.status = d.resumeStatus;
        uint40 remaining = d.remaining > o.legTimeout ? d.remaining : o.legTimeout;
        o.deadline = uint40(block.timestamp) + remaining;
        if (d.jurors[0] != address(0)) {
            for (uint256 i; i < JURY_SIZE; ++i) {
                --openCases[d.jurors[i]];
            }
        }
    }

    function _account(Order storage o, Party p) internal view returns (address) {
        if (p == Party.Seller) return o.seller;
        if (p == Party.Warehouse) return o.warehouse;
        if (p == Party.Courier) return o.courier;
        return o.buyer;
    }

    function _partyOf(Order storage o, address a) internal view returns (Party) {
        if (a == o.seller) return Party.Seller;
        if (a == o.warehouse) return Party.Warehouse;
        if (a == o.courier) return Party.Courier;
        if (a == o.buyer) return Party.Buyer;
        return Party.None;
    }

    /// @dev The jury cannot blame someone who has never held the item, and so has no bond here.
    function _hasHeld(Order storage o, Party p) internal view returns (bool) {
        return o.nextLeg >= uint8(p);
    }

    function _requireStatus(Order storage o, Status expected) internal view {
        if (o.status != expected) revert WrongStatus(o.status);
    }

    /// @dev The chip is a bare secp256k1 key, so no smart account support here.
    function _checkTag(address tag, bytes32 digest, bytes calldata sig) internal pure {
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(digest, sig);
        if (err != ECDSA.RecoverError.NoError || signer != tag) revert BadSignature(tag);
    }

    /// @dev Accepts ordinary keys and ERC-1271 smart accounts.
    function _checkSig(address signer, bytes32 digest, bytes calldata sig) internal view {
        if (!SignatureChecker.isValidSignatureNowCalldata(signer, digest, sig)) revert BadSignature(signer);
    }
}
