// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vm} from "forge-std/Test.sol";
import {Base} from "./Base.t.sol";
import {Batch} from "../src/Batch.sol";
import {CustodyEscrow} from "../src/CustodyEscrow.sol";
import {JuryPool} from "../src/JuryPool.sol";
import {Condition, Party, Order, Dispute, Scan, Verdict, Status, HandoverSigs} from "../src/Types.sol";

contract AttackTest is Base {
    uint256 internal rnd;

    function _r(uint256 n) internal returns (uint256) {
        rnd = uint256(keccak256(abi.encode(rnd)));
        return rnd % n;
    }

    function _close(Vm.Wallet memory w, uint256 id, uint8 leg, uint8 round, Condition c)
        internal
        view
        returns (bytes memory)
    {
        return _sign(w, escrow.closeDigest(id, leg, round, c));
    }

    // ---- close by signature
    function test_Close_OnlyTheHolder() public {
        uint256 id = _deliver(Condition.Perfect);
        Vm.Wallet[3] memory w = [seller, warehouse, courier];
        for (uint256 i; i < 3; ++i) {
            bytes memory s = _close(w[i], id, 3, 0, Condition.Perfect);
            vm.expectRevert();
            escrow.settleWithSig(id, s);
        }
    }

    function test_Close_DiesAfterAnyDispute_EvenIfExpired() public {
        uint256 id = _deliver(Condition.Perfect);
        bytes memory s = _close(buyer, id, 3, 0, Condition.Perfect);
        _dispute(id, seller.addr);
        vm.expectRevert();
        escrow.settleWithSig(id, s);
        vm.warp(block.timestamp + JURY_WINDOW + 1);
        escrow.expireDispute(id);
        vm.expectRevert();
        escrow.settleWithSig(id, s);
    }

    function test_Close_BuyerSignatureCannotCloseAReturn_AndNoReplay() public {
        uint256 id = _deliver(Condition.Perfect);
        bytes memory s = _close(buyer, id, 3, 0, Condition.Perfect);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Perfect);
            vm.expectRevert();
            escrow.settleWithSig(id, s);
        }
        escrow.settleWithSig(id, _close(seller, id, 6, 0, Condition.Perfect));
        bytes memory again = _close(seller, id, 6, 0, Condition.Perfect);
        vm.expectRevert();
        escrow.settleWithSig(id, again);
    }

    function test_Close_NotOnAnotherOrder() public {
        uint256 id = _deliver(Condition.Perfect);
        escrow.settleWithSig(id, _close(buyer, id, 3, 0, Condition.Perfect));
        bytes memory old = _close(buyer, id, 3, 0, Condition.Perfect);
        tag = vm.createWallet("chip2");
        uint256 id2 = _deliver(Condition.Perfect);
        vm.expectRevert();
        escrow.settleWithSig(id2, old);
    }

    function test_DeliverAndClose_IsAllOrNothing() public {
        Batch b = new Batch();
        uint256 id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        Scan memory s = _scan(Condition.Perfect);
        s.opened = true;
        HandoverSigs memory sigs = _sigs(id, s);
        Batch.Call3[] memory c = new Batch.Call3[](2);
        c[0] = Batch.Call3(address(escrow), false, abi.encodeCall(escrow.handover, (id, s, sigs)));
        c[1] = Batch.Call3(
            address(escrow),
            false,
            abi.encodeCall(escrow.settleWithSig, (id, _close(courier, id, 3, 0, Condition.Perfect)))
        );
        vm.expectRevert();
        b.aggregate3(c);
        assertEq(escrow.getOrder(id).nextLeg, 2);
        c[1].callData = abi.encodeCall(escrow.settleWithSig, (id, _close(buyer, id, 3, 0, Condition.Perfect)));
        b.aggregate3(c);
        assertEq(_status(id), uint256(Status.Settled));
        assertEq(escrow.available(seller.addr), START + PRICE);
        assertEq(escrow.locked(courier.addr) + escrow.locked(warehouse.addr) + escrow.locked(seller.addr), 0);
    }

    // ---- random walk over every action
    function testFuzz_RandomLives(uint256 seed) public {
        rnd = seed;
        uint256 total = address(escrow).balance + PRICE;
        uint256 fees;
        uint256 id = _listAndBuy();
        address spare = makeAddr("spare");
        _fund(spare);
        total += START;
        for (uint256 step; step < 40; ++step) {
            Order memory o = escrow.getOrder(id);
            Status st = o.status;
            if (st == Status.Settled) break;
            if (st == Status.Disputed) {
                Dispute memory d = escrow.getDispute(id);
                bool drawn = d.jurors[0] != address(0);
                if (!drawn) {
                    // nobody leaves, late jurors are never picked
                    vm.prank(jurorWallets[0].addr);
                    vm.expectRevert(JuryPool.DrawPending.selector);
                    escrow.leaveJury();
                    uint256 k = _r(4);
                    if (k == 0) {
                        vm.roll(block.number + 300);
                        escrow.drawJury(id);
                    } else if (k == 1 && !escrow.isJuror(spare)) {
                        vm.prank(spare);
                        escrow.joinJury();
                        _draw(id);
                        d = escrow.getDispute(id);
                        for (uint256 i; i < 3; ++i) {
                            assertTrue(d.jurors[i] != spare);
                        }
                        vm.prank(spare);
                        escrow.leaveJury();
                    } else if (k == 2) {
                        vm.warp(d.juryDeadline + 1);
                        escrow.expireDispute(id);
                    } else {
                        _draw(id);
                    }
                    continue;
                }
                if (_r(5) == 0) {
                    vm.warp(d.juryDeadline + 1);
                    escrow.expireDispute(id);
                    continue;
                }
                Verdict memory v = Verdict(Party(_r(6)), Condition(_r(4)), _r(2) == 0, 0);
                (address[] memory who, bytes[] memory sg) = _votes(id, v, 2 + _r(2));
                try escrow.resolveDispute(id, v, who, sg) {}
                catch (bytes memory e) {
                    assertEq(bytes4(e), CustodyEscrow.BadVerdict.selector);
                }
                continue;
            }
            uint256 a = _r(6);
            if (a < 3 && o.nextLeg < 6 && st != Status.Returned) {
                uint256 c = uint256(o.condition);
                if (_r(3) == 0 && c < 2) ++c;
                if (c > 3) continue;
                Scan memory s = _scan(Condition(c));
                s.opened = _r(3) == 0;
                s.sealIntact = _r(4) != 0;
                if (_r(4) == 0) s.weightGrams = 400;
                _hand(id, s);
            } else if (a == 3) {
                Vm.Wallet[4] memory w = [seller, warehouse, courier, buyer];
                uint256 i = _r(4);
                if (escrow.getDispute(id).claimedBy >> i & 1 == 0) {
                    _dispute(id, w[i].addr);
                    fees += FEE;
                }
            } else if (a == 4 && _r(3) == 0) {
                vm.warp(uint256(o.deadline) + 1);
                escrow.settle(id);
            } else if (a == 5 && _r(3) == 0 && (st == Status.Delivered || st == Status.Returned)) {
                bytes memory sg = _close(
                    st == Status.Delivered ? buyer : seller, id, o.nextLeg, escrow.getDispute(id).round, o.condition
                );
                escrow.settleWithSig(id, sg);
            }
        }
        // whatever happened, the order can always be finished
        Order memory f = escrow.getOrder(id);
        if (f.status == Status.Disputed) {
            vm.warp(uint256(escrow.getDispute(id).juryDeadline) + 1);
            escrow.expireDispute(id);
            f = escrow.getOrder(id);
        }
        if (f.status != Status.Settled) {
            vm.warp(uint256(f.deadline) + 1);
            escrow.settle(id);
        }
        assertEq(address(escrow).balance, total + fees);
        uint256 sum =
            _worth(seller.addr) + _worth(warehouse.addr) + _worth(courier.addr) + _worth(buyer.addr) + _worth(spare);
        for (uint256 i; i < 5; ++i) {
            sum += _worth(jurorWallets[i].addr);
        }
        assertEq(sum, total + fees); // every wei has an owner
        assertEq(
            escrow.locked(seller.addr) + escrow.locked(warehouse.addr) + escrow.locked(courier.addr)
                + escrow.locked(buyer.addr),
            0
        );
        // and no juror is stuck
        for (uint256 i; i < 5; ++i) {
            vm.prank(jurorWallets[i].addr);
            escrow.leaveJury();
        }
        assertEq(escrow.jurorCount(), escrow.isJuror(spare) ? 1 : 0);
        uint16[4] memory b = escrow.getOrder(id).liabilityBps;
        assertLe(uint256(b[0]) + b[1] + b[2] + b[3], 10000);
    }

    // ---- jury-completed handovers on every leg
    function test_CompletedHandover_ReceiverIsASuspectOnEveryLeg() public {
        for (uint8 leg = 2; leg < 6; ++leg) {
            tag = vm.createWallet(uint256(leg) + 77);
            uint256 id = _listAndBuy();
            for (uint256 i; i < leg; ++i) {
                _hand(id, Condition.Perfect);
            }
            _dispute(id, seller.addr);
            _draw(id);
            _resolve(id, Verdict(Party.None, Condition.Perfect, true, 0), 2);
            (, Party r) = escrow.route(leg);
            Order memory o = escrow.getOrder(id);
            assertEq(o.nextLeg, leg + 1);
            assertTrue(o.suspects >> uint8(r) & 1 == 1);
            vm.warp(uint256(o.deadline) + 1);
            escrow.settle(id);
        }
    }
}
