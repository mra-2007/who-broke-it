// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import {Base} from "./Base.t.sol";
import {Condition, Scan} from "../src/Types.sol";

/// @notice How the same rules answer for fakes and for mixed-up stock, when somebody opens the box.
contract TracksTest is Base {
    /// @dev Opened handovers, then one that finds the wrong item. Nobody signs again, so the clock closes it.
    function _run(uint256 failAt) internal returns (int256[4] memory change) {
        address[4] memory who = [seller.addr, warehouse.addr, courier.addr, buyer.addr];
        for (uint256 i; i < 4; ++i) {
            change[i] = -int256(_worth(who[i]) + who[i].balance);
        }
        uint256 id = _listAndBuy();
        for (uint256 leg; leg <= failAt; ++leg) {
            Scan memory s = _scan(leg == failAt ? Condition.Lost : Condition.Perfect);
            s.opened = true;
            _hand(id, s);
        }
        vm.warp(block.timestamp + LEG_TIMEOUT + 1);
        escrow.settle(id);
        assertEq(escrow.locked(seller.addr) + escrow.locked(warehouse.addr) + escrow.locked(courier.addr), 0);
        for (uint256 i; i < 4; ++i) {
            change[i] += int256(_worth(who[i]) + who[i].balance);
        }
    }

    function test_FakeFoundAtIntake_SellerGetsNothing_WarehouseIsClear() public {
        int256[4] memory c = _run(0);
        for (uint256 i; i < 4; ++i) {
            assertEq(c[i], 0);
        }
    }

    function test_WrongUnitFoundAtPickup_WarehousePaysTheSeller() public {
        int256[4] memory c = _run(1);
        assertEq(c[0], int256(uint256(PRICE)));
        assertEq(c[1], -int256(uint256(PRICE)));
        assertEq(c[2], 0);
        assertEq(c[3], 0);
    }
}
