// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {Condition, Party, Order, Scan, Verdict, Status} from "../src/Types.sol";

contract ReviewTest is Base {
    function _open(Condition c) internal pure returns (Scan memory s) {
        s = _scan(c);
        s.opened = true;
    }

    function _bps(uint256 id) internal view returns (uint16[4] memory) {
        return escrow.getOrder(id).liabilityBps;
    }

    function _toDoor() internal returns (uint256 id) {
        id = _listAndBuy();
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
    }

    /// @dev Two people signing together must never cost a third person anything.
    function test_CourierAndBuyerCannotChargeTheOthers() public {
        uint256 id = _toDoor();
        _hand(id, _open(Condition.Damaged));
        assertEq(_bps(id)[0], 0);
        assertEq(_bps(id)[1], 0);
        assertEq(_bps(id)[2], 6000);
    }

    /// @dev The fair route for a courier surprised at the door: do not sign, dispute, and share the loss.
    function test_SurpriseAtTheDoorIsSharedThroughADispute() public {
        uint256 id = _toDoor();
        _dispute(id, courier.addr);
        _draw(id);
        _resolve(id, Verdict(Party.Unknown, Condition.Damaged, true, 0), 2);
        uint16[4] memory b = _bps(id);
        assertGt(b[0], 0);
        assertGt(b[1], 0);
        assertGt(b[2], 0);
        assertEq(b[0] + b[1] + b[2], 6000);
        assertEq(b[3], 0);
        assertEq(_status(id), uint256(Status.Delivered));
    }

    function test_RefusingAPickupDoesNotRemoveTheCourierFromTheSuspects() public {
        uint256 id = _toDoor();
        _hand(id, _open(Condition.Perfect));
        _dispute(id, buyer.addr);
        _draw(id);
        _resolve(id, Verdict(Party.None, Condition.Perfect, true, 0), 2);
        _hand(id, Condition.Perfect);
        _hand(id, Condition.Perfect);
        _dispute(id, seller.addr);
        _draw(id);
        _resolve(id, Verdict(Party.Unknown, Condition.Damaged, false, 0), 2);
        assertGt(_bps(id)[2], 0);
    }

    /// @dev Any mix of opened boxes, broken seals and weights must conserve money and never revert.
    function testFuzz_OpenedScansConserveMoney(uint8[6] memory raw, uint8 open_, uint8 seals, uint8 light, uint8 stop)
        public
    {
        uint256 total = _worth(seller.addr) + _worth(warehouse.addr) + _worth(courier.addr) + _worth(buyer.addr) + PRICE;
        uint256 id = _listAndBuy();
        uint8 c;
        uint256 legs = uint256(stop) % 2 == 0 ? 3 : 6;
        for (uint256 i; i < legs; ++i) {
            uint8 n = raw[i] % 3;
            if (n > c) c = n;
            Scan memory s = _scan(Condition(c));
            s.opened = open_ >> i & 1 == 1;
            s.sealIntact = seals >> i & 1 == 0;
            if (light >> i & 1 == 1) s.weightGrams = 500;
            _hand(id, s);
        }
        vm.warp(block.timestamp + 30 days);
        escrow.settle(id);
        uint16[4] memory b = _bps(id);
        assertEq(b[0] + b[1] + b[2] + b[3], c == 0 ? 0 : c == 1 ? 2000 : 6000);
        assertEq(_worth(seller.addr) + _worth(warehouse.addr) + _worth(courier.addr) + _worth(buyer.addr), total);
        assertEq(escrow.locked(seller.addr) + escrow.locked(warehouse.addr) + escrow.locked(courier.addr), 0);
    }

    function test_PaddingHasALimit() public {
        vm.pauseGasMetering();
        for (uint256 i; i < 320; ++i) {
            tag = vm.createWallet(uint256(keccak256(abi.encode(i, "chip"))));
            uint256 id = _listAndBuy2();
            vm.prank(buyer.addr);
            escrow.settle(id);
        }
        assertEq(escrow.riskOf(courier.addr), 5e9);
    }

    function _listAndBuy2() internal returns (uint256 id) {
        id = _list(seller, tag);
        vm.deal(buyer.addr, PRICE);
        vm.prank(buyer.addr);
        escrow.buy{value: PRICE}(id);
        for (uint256 i; i < 3; ++i) {
            _hand(id, Condition.Perfect);
        }
    }
}
