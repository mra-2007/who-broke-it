// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base, Vm} from "./Base.t.sol";
import {CustodyEscrow} from "../src/CustodyEscrow.sol";
import {Vault} from "../src/Vault.sol";
import {JuryPool} from "../src/JuryPool.sol";
import {ItemRegistry} from "../src/ItemRegistry.sol";
import {Party, Condition, Status, Order, Dispute, HandoverSigs, Scan, Verdict} from "../src/Types.sol";

contract CustodyEscrowTest is Base {
    // ------------------------------------------------------------ happy path

    function test_PerfectDelivery_PaysSellerEarlyThenInFull() public {
        uint256 id = _deliver(Condition.Perfect);
        assertEq(_worth(seller.addr), START + 0.5 ether, "half at a sealed delivery");

        vm.warp(block.timestamp + RETURN_WINDOW + 1);
        escrow.settle(id);
        assertEq(escrow.available(seller.addr), START + PRICE);
        assertEq(escrow.available(warehouse.addr), START);
        assertEq(escrow.available(courier.addr), START);
        assertEq(escrow.passportOf(tag.addr).owner, buyer.addr, "item now belongs to the buyer");
    }

    function test_OpeningAtTheDoorUnlocks90Percent_AndARefundIsStillCovered() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        Scan memory s = _scan(Condition.Perfect);
        s.opened = true;
        _hand(id, s);
        assertEq(_worth(seller.addr), START + 0.9 ether);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Perfect);
        }
        vm.prank(seller.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), PRICE);
        assertEq(escrow.available(seller.addr), START);
    }

    function test_BuyerCanConfirmEarly() public {
        uint256 id = _deliver(Condition.Perfect);
        vm.expectRevert(CustodyEscrow.TooEarly.selector);
        escrow.settle(id);
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(escrow.available(seller.addr), START + PRICE);
    }

    // -------------------------------------------------------- the core rule

    function test_CourierDamage_BuyerKeepsItem_CourierPays() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Damaged);
        assertEq(escrow.getOrder(id).advanceBps, 0, "no early payout on a damaged delivery");
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(escrow.available(courier.addr), START - 0.6 ether);
        assertEq(escrow.available(buyer.addr), 0.6 ether);
        assertEq(escrow.available(seller.addr), START + PRICE);
    }

    function test_WarehouseDamagesReturn_WarehousePaysSeller_BuyerRefundedInFull() public {
        uint256 id = _deliver(Condition.Perfect);
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Damaged);
        vm.prank(seller.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), PRICE);
        assertEq(escrow.available(warehouse.addr), START - 0.6 ether);
        assertEq(escrow.available(seller.addr), START + 0.6 ether);
        assertEq(escrow.available(courier.addr), START);
    }

    function test_BuyerDamagesItem_RefundIsReduced() public {
        uint256 id = _deliver(Condition.Perfect);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Worn);
        }
        vm.prank(seller.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), 0.8 ether);
        assertEq(escrow.available(seller.addr), START + 0.2 ether);
    }

    function test_DamageIsSplitWhenTwoPartiesCauseIt() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Worn); // warehouse: 20%
        _hand(id, Condition.Damaged); // courier: another 40%
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(escrow.available(warehouse.addr), START - 0.2 ether);
        assertEq(escrow.available(courier.addr), START - 0.4 ether);
        assertEq(escrow.available(buyer.addr), 0.6 ether);
    }

    function test_ItemVanishes_HolderPaysFullPrice() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        vm.warp(block.timestamp + LEG_TIMEOUT + 1);
        escrow.settle(id);
        assertEq(escrow.available(courier.addr), START - PRICE);
        assertEq(escrow.available(buyer.addr), PRICE);
        assertEq(escrow.available(seller.addr), START + PRICE);
        assertEq(uint256(escrow.passportOf(tag.addr).condition), uint256(Condition.Lost));
    }

    function test_SellerNeverShips_BuyerRefunded() public {
        uint256 id = _listAndBuy();
        vm.warp(block.timestamp + LEG_TIMEOUT + 1);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), PRICE);
        assertEq(escrow.available(seller.addr), START);
        assertEq(uint256(escrow.passportOf(tag.addr).condition), uint256(Condition.Perfect));
    }

    // ------------------------------------------------------------- disputes

    function test_HiddenDamage_JuryBlamesCourier() public {
        uint256 id = _deliver(Condition.Perfect); // the box looked fine
        _dispute(id, buyer.addr);
        _draw(id);
        _resolve(id, Verdict(Party.Courier, Condition.Damaged, false, bytes32("why")), 3);
        assertEq(escrow.available(buyer.addr), FEE, "fee repaid by the loser");
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), FEE + 0.6 ether);
        assertEq(_worth(courier.addr), START - 0.6 ether - FEE);
        assertEq(escrow.available(seller.addr), START + PRICE);
    }

    function test_BrickInTheBox_JuryBlamesBuyer() public {
        uint256 id = _deliver(Condition.Perfect);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Perfect);
        }
        _dispute(id, seller.addr);
        _draw(id);
        _resolve(id, Verdict(Party.Buyer, Condition.Lost, false, bytes32("brick")), 2);
        vm.prank(seller.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), 0);
        assertEq(escrow.available(seller.addr), START + PRICE);
    }

    function test_BaselessClaim_CostsOnlyTheClaimant() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, buyer.addr);
        _draw(id);
        _resolve(id, Verdict(Party.None, Condition.Perfect, false, bytes32("no")), 2);
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), 0);
        assertEq(escrow.available(courier.addr), START);
        assertEq(escrow.available(seller.addr), START + PRICE);
    }

    function test_JuryCompletesHandoverWhenBuyerWontSign() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        _dispute(id, courier.addr);
        _draw(id);
        _resolve(id, Verdict(Party.None, Condition.Perfect, true, bytes32("refused")), 2);
        assertEq(_status(id), uint256(Status.Delivered));
        vm.warp(block.timestamp + RETURN_WINDOW + 1);
        escrow.settle(id);
        assertEq(_worth(courier.addr), START);
        assertEq(escrow.available(seller.addr), START + PRICE);
    }

    function test_JuryCannotForceAPartyIntoTheDeal() public {
        uint256 id = _listAndBuy();
        _dispute(id, seller.addr);
        _draw(id);
        Verdict memory v = Verdict(Party.None, Condition.Perfect, true, 0);
        (address[] memory who, bytes[] memory sigs) = _votes(id, v, 2);
        vm.expectRevert(CustodyEscrow.BadVerdict.selector);
        escrow.resolveDispute(id, v, who, sigs);
    }

    function test_JuryCannotBlameSomeoneWhoNeverHeldIt() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _dispute(id, seller.addr);
        _draw(id);
        Verdict memory v = Verdict(Party.Courier, Condition.Lost, false, 0);
        (address[] memory who, bytes[] memory sigs) = _votes(id, v, 2);
        vm.expectRevert(CustodyEscrow.BadVerdict.selector);
        escrow.resolveDispute(id, v, who, sigs);
    }

    function test_SilentJury_RecordStandsAndFeeReturned() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, buyer.addr);
        _draw(id);
        vm.warp(block.timestamp + JURY_WINDOW + 1);
        escrow.expireDispute(id);
        assertEq(escrow.available(buyer.addr), FEE);
        assertEq(_status(id), uint256(Status.Delivered));
        assertEq(escrow.openCases(escrow.getDispute(id).jurors[0]), 0);
    }

    function test_OneJurorIsNotEnough_AndCannotVoteTwice() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, buyer.addr);
        _draw(id);
        Verdict memory v = Verdict(Party.Courier, Condition.Damaged, false, 0);
        (address[] memory who, bytes[] memory sigs) = _votes(id, v, 1);
        vm.expectRevert(CustodyEscrow.NoQuorum.selector);
        escrow.resolveDispute(id, v, who, sigs);

        (who, sigs) = _votes(id, v, 2);
        who[1] = who[0];
        sigs[1] = sigs[0];
        vm.expectRevert(CustodyEscrow.NoQuorum.selector);
        escrow.resolveDispute(id, v, who, sigs);
    }

    function test_UndrawnJurorCannotVote() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, buyer.addr);
        _draw(id);
        Verdict memory v = Verdict(Party.Courier, Condition.Damaged, false, 0);
        (address[] memory who, bytes[] memory sigs) = _votes(id, v, 2);
        who[1] = seller.addr;
        vm.expectRevert(JuryPool.NotJuror.selector);
        escrow.resolveDispute(id, v, who, sigs);
    }

    function test_JuryDraw_WaitsForFutureBlock_ExcludesParties_LocksJurors() public {
        vm.prank(courier.addr);
        escrow.joinJury();
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, buyer.addr);
        vm.expectRevert(CustodyEscrow.TooEarly.selector);
        escrow.drawJury(id);
        _draw(id);
        address[3] memory j = escrow.getDispute(id).jurors;
        assertTrue(j[0] != j[1] && j[1] != j[2] && j[0] != j[2]);
        for (uint256 i; i < 3; ++i) {
            assertTrue(j[i] != courier.addr);
        }
        vm.prank(j[0]);
        vm.expectRevert(JuryPool.JurorBusy.selector);
        escrow.leaveJury();
        vm.expectRevert(CustodyEscrow.JuryAlreadyDrawn.selector);
        escrow.drawJury(id);
    }

    // ------------------------------------------------- closing by signature

    function _closeSig(Vm.Wallet memory w, uint256 id) internal view returns (bytes memory) {
        return _sign(
            w,
            escrow.closeDigest(
                id, escrow.getOrder(id).nextLeg, escrow.getDispute(id).round, escrow.getOrder(id).condition
            )
        );
    }

    function test_BuyerClosesAtTheDoorWithASignature_SellerPaidInFull() public {
        uint256 id = _deliver(Condition.Perfect);
        bytes memory sig = _closeSig(buyer, id);
        vm.prank(address(0xCAFE)); // anyone can relay it
        escrow.settleWithSig(id, sig);
        assertEq(_status(id), uint256(Status.Settled));
        assertEq(escrow.available(seller.addr), START + PRICE);
        assertEq(escrow.locked(warehouse.addr) + escrow.locked(courier.addr) + escrow.locked(seller.addr), 0);
        assertEq(escrow.passportOf(tag.addr).owner, buyer.addr);
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.WrongStatus.selector, Status.Settled));
        escrow.settleWithSig(id, sig);
    }

    function test_SellerClosesAReturnWithASignature() public {
        uint256 id = _deliver(Condition.Perfect);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Perfect);
        }
        bytes memory wrong = _closeSig(buyer, id);
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.BadSignature.selector, seller.addr));
        escrow.settleWithSig(id, wrong);
        escrow.settleWithSig(id, _closeSig(seller, id));
        assertEq(escrow.available(buyer.addr), PRICE);
    }

    function test_CloseSignatureDiesWithAReportOrAReturn() public {
        uint256 id = _deliver(Condition.Perfect);
        bytes memory old = _closeSig(buyer, id);
        _dispute(id, buyer.addr);
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.WrongStatus.selector, Status.Disputed));
        escrow.settleWithSig(id, old);
        _draw(id);
        _resolve(id, Verdict(Party.None, Condition.Perfect, false, 0), 2);
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.BadSignature.selector, buyer.addr));
        escrow.settleWithSig(id, old);
        bytes memory second = _closeSig(buyer, id);
        _hand(id, Condition.Perfect); // the buyer sends it back after all
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.WrongStatus.selector, Status.Returning));
        escrow.settleWithSig(id, second);
    }

    function test_NobodyElseCanSignTheCloseAndNotOnTheRoad() public {
        uint256 id = _listAndBuy();
        bytes memory early = _sign(buyer, escrow.closeDigest(id, 3, 0, Condition.Perfect));
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.WrongStatus.selector, Status.Outbound));
        escrow.settleWithSig(id, early);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Perfect);
        }
        bytes memory forged = _closeSig(courier, id);
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.BadSignature.selector, buyer.addr));
        escrow.settleWithSig(id, forged);
    }

    // --------------------------------------------------- an honest jury draw

    /// @dev The attack: wait for the seed, then add fake jurors until the draw favours them.
    function testFuzz_JurorsWhoJoinAfterADisputeCannotBeDrawn(bytes32 seed, uint8 extra) public {
        vm.assume(seed != 0); // a zero hash means the block is too old
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, seller.addr);
        vm.roll(block.number + 2);
        vm.setBlockhash(block.number - 1, seed);
        for (uint256 i; i < uint256(extra) % 20 + 1; ++i) {
            address fake = address(uint160(0xFA4E0000 + i));
            _fund(fake);
            vm.prank(fake);
            escrow.joinJury();
        }
        escrow.drawJury(id);
        address[3] memory drawn = escrow.getDispute(id).jurors;
        for (uint256 i; i < 3; ++i) {
            _jurorWallet(drawn[i]); // reverts unless this is one of the five who were there before
        }
    }

    function test_NobodyLeavesTheJuryWhileADrawIsDue() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, seller.addr);
        for (uint256 i; i < 5; ++i) {
            vm.prank(jurorWallets[i].addr);
            vm.expectRevert(JuryPool.DrawPending.selector);
            escrow.leaveJury();
        }
        _draw(id);
        address[3] memory drawn = escrow.getDispute(id).jurors;
        for (uint256 i; i < 5; ++i) {
            address a = jurorWallets[i].addr;
            if (a == drawn[0] || a == drawn[1] || a == drawn[2]) continue;
            vm.prank(a);
            escrow.leaveJury();
        }
        assertEq(escrow.jurorCount(), 3);
    }

    function test_AnUndrawnDisputeStopsBlockingExitsOnceItExpires() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, seller.addr);
        vm.warp(block.timestamp + JURY_WINDOW + 1);
        escrow.expireDispute(id);
        vm.prank(jurorWallets[0].addr);
        escrow.leaveJury();
        assertEq(escrow.jurorCount(), 4);
    }

    function test_AStaleDrawTakesTheNewPoolSize() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, seller.addr);
        assertEq(escrow.getDispute(id).poolSize, 5);
        address late = address(0xBEEF);
        _fund(late);
        vm.prank(late);
        escrow.joinJury();
        vm.roll(block.number + 300);
        escrow.drawJury(id);
        assertEq(escrow.getDispute(id).poolSize, 6);
        _draw(id);
        assertTrue(escrow.getDispute(id).jurors[0] != address(0));
        vm.prank(late);
        try escrow.leaveJury() {}
        catch (bytes memory reason) {
            assertEq(bytes4(reason), JuryPool.JurorBusy.selector); // drawn, so not free yet
        }
    }

    function test_StaleDrawBlockIsReplaced() public {
        uint256 id = _deliver(Condition.Perfect);
        _dispute(id, buyer.addr);
        vm.roll(block.number + 1000);
        escrow.drawJury(id);
        assertEq(escrow.getDispute(id).drawBlock, block.number + 1);
        _draw(id);
        assertTrue(escrow.getDispute(id).jurors[2] != address(0));
    }

    function test_EachPartyDisputesOnce_AndOutsidersCannot() public {
        uint256 id = _deliver(Condition.Perfect);
        vm.deal(address(this), 1 ether);
        vm.expectRevert(CustodyEscrow.NotAllowed.selector);
        escrow.openDispute{value: FEE}(id, 0);
        _dispute(id, buyer.addr);
        vm.warp(block.timestamp + JURY_WINDOW + 1);
        escrow.expireDispute(id);
        vm.deal(buyer.addr, FEE);
        vm.prank(buyer.addr);
        vm.expectRevert(CustodyEscrow.AlreadyClaimed.selector);
        escrow.openDispute{value: FEE}(id, 0);
    }

    function test_WorstCase_OneBondCoversPriceAndThreeFees() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        Party w = Party.Warehouse;
        _dispute(id, seller.addr);
        _draw(id);
        _resolve(id, Verdict(w, Condition.Worn, false, 0), 2);
        _hand(id, Condition.Worn);
        _dispute(id, courier.addr);
        _draw(id);
        _resolve(id, Verdict(w, Condition.Damaged, false, 0), 2);
        _hand(id, Condition.Damaged);
        _dispute(id, buyer.addr);
        _draw(id);
        _resolve(id, Verdict(w, Condition.Lost, false, 0), 2);
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(_worth(warehouse.addr), START - PRICE - 3 * FEE);
        assertEq(escrow.locked(warehouse.addr), 0);
    }

    // -------------------------------------------- damage inside a sealed box

    function _reportHidden(uint256 id, address by) internal {
        _dispute(id, by);
        _draw(id);
        _resolve(id, Verdict(Party.Unknown, Condition.Damaged, false, bytes32("no idea")), 2);
    }

    function test_NoClue_NewcomersShareEqually_BuyerMadeWhole() public {
        uint256 id = _deliver(Condition.Perfect);
        _reportHidden(id, buyer.addr);
        uint16[4] memory l = escrow.getOrder(id).liabilityBps;
        assertEq(l[0], 1999);
        assertEq(l[1], 1999);
        assertEq(l[2], 2002, "rounding dust goes to the last suspect");
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(escrow.available(buyer.addr), 0.6 ether + FEE);
    }

    function test_BrokenSeal_PointsToWhoeverHadIt() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        Scan memory s = _scan(Condition.Perfect);
        s.sealIntact = false;
        _hand(id, s); // the warehouse hands over a box with a broken seal
        _hand(id, s);
        _reportHidden(id, buyer.addr);
        assertEq(escrow.getOrder(id).liabilityBps[1], 6000);
    }

    function test_LighterReturn_PointsToBuyer_AndSmallScaleErrorsDoNot() public {
        uint256 id = _deliver(Condition.Perfect);
        Scan memory s = _scan(Condition.Perfect);
        s.weightGrams = 820; // 2.5% is within tolerance
        uint256 snap = vm.snapshotState();
        _hand(id, s);
        assertEq(uint256(escrow.getOrder(id).clue), uint256(Party.None));
        vm.revertToState(snap);
        s.weightGrams = 300;
        _hand(id, s);
        _hand(id, s);
        _hand(id, s);
        _reportHidden(id, seller.addr);
        assertEq(escrow.getOrder(id).liabilityBps[3], 6000);
        (, uint64 blame) = escrow.records(buyer.addr);
        assertEq(blame, 0, "buyers are never scored");
    }

    function test_OpeningTheBoxClearsEarlierHolders() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        Scan memory s = _scan(Condition.Perfect);
        s.opened = true;
        _hand(id, s); // the courier looks inside
        _hand(id, Condition.Perfect);
        assertEq(escrow.unknownShares(id)[2], 10_000);
    }

    function test_BadTrackRecordCarriesMore() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Damaged); // the courier earns one blame
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Damaged);
        }
        vm.prank(seller.addr);
        escrow.settle(id);

        tag = vm.createWallet("second-item");
        vm.deal(buyer.addr, PRICE);
        id = _deliver(Condition.Perfect);
        uint16[4] memory s = escrow.unknownShares(id);
        assertEq(s[0], s[1]);
        assertApproxEqAbs(s[2], 4286, 2, "3 parts in 7");
        assertEq(uint256(s[0]) + s[1] + s[2], 10_000);
    }

    // ----------------------------------------------------------- signatures

    function test_CopiedLabelFails_WithoutTheRealChip() public {
        uint256 id = _listAndBuy();
        HandoverSigs memory s = _sigs(id, _scan(Condition.Perfect));
        Vm.Wallet memory fake = vm.createWallet("copied-sticker");
        s.tag = _sign(fake, escrow.handoverDigest(id, 0, _scan(Condition.Perfect)));
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.BadSignature.selector, tag.addr));
        escrow.handover(id, _scan(Condition.Perfect), s);
    }

    function test_GiverCannotRewriteWhatReceiverSigned() public {
        uint256 id = _listAndBuy();
        HandoverSigs memory s = _sigs(id, _scan(Condition.Worn));
        vm.expectRevert();
        escrow.handover(id, _scan(Condition.Perfect), s);
    }

    function test_OldHandoverCannotBeReplayed() public {
        uint256 id = _listAndBuy();
        HandoverSigs memory s = _sigs(id, _scan(Condition.Perfect));
        escrow.handover(id, _scan(Condition.Perfect), s);
        vm.expectRevert();
        escrow.handover(id, _scan(Condition.Perfect), s);
    }

    function test_ConditionCannotImprove() public {
        uint256 id = _listAndBuy();
        _hand(id, Condition.Damaged);
        HandoverSigs memory s = _sigs(id, _scan(Condition.Perfect));
        vm.expectRevert(CustodyEscrow.ConditionCannotImprove.selector);
        escrow.handover(id, _scan(Condition.Perfect), s);
    }

    function test_NoReturnAfterWindowCloses() public {
        uint256 id = _deliver(Condition.Perfect);
        HandoverSigs memory s = _sigs(id, _scan(Condition.Perfect));
        vm.warp(block.timestamp + RETURN_WINDOW + 1);
        vm.expectRevert(CustodyEscrow.TooLate.selector);
        escrow.handover(id, _scan(Condition.Perfect), s);
    }

    function test_ReceiverWithoutBondCannotTakeItem() public {
        uint256 id = _listAndBuy();
        vm.prank(warehouse.addr);
        escrow.withdraw(START);
        HandoverSigs memory s = _sigs(id, _scan(Condition.Perfect));
        vm.expectRevert(abi.encodeWithSelector(Vault.InsufficientBond.selector, warehouse.addr, PRICE + 3 * FEE, 0));
        escrow.handover(id, _scan(Condition.Perfect), s);
    }

    // -------------------------------------------------------- item passport

    function test_ReturnedDamagedItemCannotBeSoldAsNew() public {
        uint256 id = _listAndBuy();
        for (uint256 i; i < 6; ++i) {
            _hand(id, i < 4 ? Condition.Perfect : Condition.Worn);
        }
        vm.prank(seller.addr);
        escrow.settle(id);
        uint256 again = _list();
        assertEq(uint256(escrow.getOrder(again).condition), uint256(Condition.Worn));

        // Losing a worn item still costs the holder its whole asking price.
        vm.prank(buyer.addr);
        escrow.buy{value: PRICE}(again);
        _hand(again, Condition.Worn);
        uint256 before = _worth(warehouse.addr);
        vm.warp(block.timestamp + LEG_TIMEOUT + 1);
        escrow.settle(again);
        assertEq(_worth(warehouse.addr), before - PRICE);
        vm.expectRevert(ItemRegistry.ItemIsLost.selector);
        vm.prank(seller.addr);
        escrow.list(warehouse.addr, courier.addr, tag.addr, PRICE, RETURN_WINDOW, LEG_TIMEOUT, "");
    }

    function test_AnotherSellerCannotListTheSameUnit() public {
        _list();
        Vm.Wallet memory rival = vm.createWallet("rival");
        _fund(rival.addr);
        bytes memory sig = _sign(tag, escrow.registerDigest(rival.addr));
        vm.expectRevert(abi.encodeWithSelector(ItemRegistry.NotItemOwner.selector, seller.addr));
        vm.prank(rival.addr);
        escrow.list(warehouse.addr, courier.addr, tag.addr, PRICE, RETURN_WINDOW, LEG_TIMEOUT, sig);
    }

    function test_SameUnitCannotBeInTwoOrders() public {
        uint256 id = _list();
        vm.expectRevert(abi.encodeWithSelector(ItemRegistry.ItemInOrder.selector, id));
        vm.prank(seller.addr);
        escrow.list(warehouse.addr, courier.addr, tag.addr, PRICE, RETURN_WINDOW, LEG_TIMEOUT, "");
    }

    function test_CannotRegisterAChipYouDoNotHave() public {
        vm.expectRevert(abi.encodeWithSelector(CustodyEscrow.BadSignature.selector, tag.addr));
        vm.prank(seller.addr);
        escrow.list(warehouse.addr, courier.addr, tag.addr, PRICE, RETURN_WINDOW, LEG_TIMEOUT, "");
    }

    function test_CancelFreesBondAndItem() public {
        uint256 id = _list();
        vm.expectRevert(CustodyEscrow.NotAllowed.selector);
        escrow.cancel(id);
        vm.prank(seller.addr);
        escrow.cancel(id);
        assertEq(escrow.available(seller.addr), START);
        _list();
    }

    // ----------------------------------------------------------------- vault

    function test_WithdrawCannotBeReentered() public {
        Reenterer attacker = new Reenterer(escrow);
        vm.deal(address(attacker), 1 ether);
        attacker.start();
        vm.expectRevert(Vault.TransferFailed.selector);
        attacker.attack();
        assertEq(escrow.available(address(attacker)), 1 ether);
    }

    function test_CannotWithdrawLockedBond() public {
        _list();
        vm.prank(seller.addr);
        vm.expectRevert();
        escrow.withdraw(START);
    }

    // ------------------------------------------------------------------ fuzz

    /// @dev The promise to honest parties: pass the item on as you received it and you pay
    ///      nothing, whatever the other three sign, together or alone.
    function testFuzz_HonestHolderNeverPays(uint8[6] memory raw, uint8 honestRaw, bool goesBack) public {
        Party honest = honestRaw % 2 == 0 ? Party.Warehouse : Party.Courier;
        uint256 id = _listAndBuy();
        uint256 legs = goesBack ? 6 : 3;
        uint8 c;
        for (uint8 leg; leg < legs; ++leg) {
            (Party giver,) = escrow.route(leg);
            if (giver != honest) c = uint8(bound(raw[leg], c, 3));
            _hand(id, Condition(c));
        }
        vm.prank(goesBack ? seller.addr : buyer.addr);
        escrow.settle(id);
        assertEq(_worth(_wallet(honest).addr), START);
    }

    /// @dev Whatever happens, money is only moved: never created, lost or left behind.
    function testFuzz_SettlementConservesMoney(uint8[6] memory raw, uint8 stopAt, uint8 jury) public {
        uint256 id = _listAndBuy();
        uint256 total = address(escrow).balance;
        uint8 c;
        uint256 legs = bound(stopAt, 0, 6);
        for (uint256 leg; leg < legs; ++leg) {
            c = uint8(bound(raw[leg], c, 3));
            Scan memory s = _scan(Condition(c));
            s.opened = leg == 2 && raw[0] % 2 == 0;
            _hand(id, s);
        }
        // Once opened at the door, only the buyer is a suspect, so "unknown" is not a verdict.
        bool canSplit = legs != 3 || raw[0] % 2 == 1;
        if (jury % 2 == 0 && c < 3) {
            _dispute(id, seller.addr);
            total += FEE;
            _draw(id);
            uint256 maxParty = legs > 3 ? 3 : legs;
            _resolve(
                id,
                Verdict(
                    jury % 3 == 0 && canSplit ? Party.Unknown : Party(bound(jury, 0, maxParty)),
                    Condition(c + 1),
                    false,
                    0
                ),
                2 + jury % 3 / 2
            );
        }
        vm.warp(block.timestamp + 30 days);
        escrow.settle(id);

        uint256 sum = _worth(seller.addr) + _worth(warehouse.addr) + _worth(courier.addr) + _worth(buyer.addr);
        for (uint256 i; i < 5; ++i) {
            sum += _worth(jurorWallets[i].addr);
        }
        assertEq(sum, total);
        assertEq(address(escrow).balance, total);
        assertEq(escrow.locked(seller.addr) + escrow.locked(warehouse.addr) + escrow.locked(courier.addr), 0);
    }
}

contract Reenterer {
    CustodyEscrow private immutable escrow;

    constructor(CustodyEscrow e) {
        escrow = e;
    }

    function start() external {
        escrow.deposit{value: address(this).balance}();
    }

    function attack() external {
        escrow.withdraw(0.5 ether);
    }

    receive() external payable {
        escrow.withdraw(0.5 ether);
    }
}
