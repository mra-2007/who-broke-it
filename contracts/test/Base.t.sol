// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, Vm} from "forge-std/Test.sol";
import {CustodyEscrow} from "../src/CustodyEscrow.sol";
import {Party, Condition, Status, Order, Dispute, HandoverSigs, Scan, Verdict} from "../src/Types.sol";

/// @dev Shared cast and signing helpers.
abstract contract Base is Test {
    CustodyEscrow internal escrow;
    Vm.Wallet internal seller;
    Vm.Wallet internal warehouse;
    Vm.Wallet internal courier;
    Vm.Wallet internal buyer;
    Vm.Wallet internal tag;
    Vm.Wallet[5] internal jurorWallets;

    uint96 internal constant PRICE = 1 ether;
    uint32 internal constant RETURN_WINDOW = 7 days;
    uint32 internal constant LEG_TIMEOUT = 2 days;
    uint40 internal constant JURY_WINDOW = 1 days;
    uint256 internal constant START = 100 ether;
    uint256 internal constant FEE = 0.05 ether;

    function setUp() public virtual {
        escrow = new CustodyEscrow(0.1 ether, JURY_WINDOW);
        seller = vm.createWallet("seller");
        warehouse = vm.createWallet("warehouse");
        courier = vm.createWallet("courier");
        buyer = vm.createWallet("buyer");
        tag = vm.createWallet("nfc-chip");
        _fund(seller.addr);
        _fund(warehouse.addr);
        _fund(courier.addr);
        vm.deal(buyer.addr, START);
        for (uint256 i; i < 5; ++i) {
            jurorWallets[i] = vm.createWallet(string.concat("juror", vm.toString(i)));
            _fund(jurorWallets[i].addr);
            vm.prank(jurorWallets[i].addr);
            escrow.joinJury();
        }
    }

    function _fund(address a) internal {
        vm.deal(a, START);
        vm.prank(a);
        escrow.deposit{value: START}();
    }

    function _sign(Vm.Wallet memory w, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(w.privateKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function _wallet(Party p) internal view returns (Vm.Wallet memory) {
        if (p == Party.Seller) return seller;
        if (p == Party.Warehouse) return warehouse;
        if (p == Party.Courier) return courier;
        return buyer;
    }

    function _list() internal returns (uint256 id) {
        return _list(seller, tag);
    }

    function _list(Vm.Wallet memory from, Vm.Wallet memory chip) internal returns (uint256 id) {
        bytes memory sig = _sign(chip, escrow.registerDigest(from.addr));
        vm.prank(from.addr);
        id = escrow.list(warehouse.addr, courier.addr, chip.addr, PRICE, RETURN_WINDOW, LEG_TIMEOUT, sig);
    }

    function _listAndBuy() internal returns (uint256 id) {
        id = _list();
        vm.prank(buyer.addr);
        escrow.buy{value: PRICE}(id);
    }

    /// @dev A sealed box in condition `c` at its usual weight.
    function _scan(Condition c) internal pure returns (Scan memory) {
        return Scan({condition: c, sealIntact: true, opened: false, weightGrams: 800, evidence: bytes32("photo")});
    }

    function _sigs(uint256 id, Scan memory scan) internal view returns (HandoverSigs memory) {
        uint8 leg = escrow.getOrder(id).nextLeg;
        (Party g, Party r) = escrow.route(leg);
        bytes32 digest = escrow.handoverDigest(id, leg, scan);
        return HandoverSigs(_sign(_wallet(g), digest), _sign(_wallet(r), digest), _sign(tag, digest));
    }

    function _hand(uint256 id, Condition c) internal {
        _hand(id, _scan(c));
    }

    function _hand(uint256 id, Scan memory scan) internal {
        HandoverSigs memory s = _sigs(id, scan);
        escrow.handover(id, scan, s);
    }

    function _deliver(Condition c) internal returns (uint256 id) {
        id = _listAndBuy();
        for (uint256 i; i < 3; ++i) {
            _hand(id, c);
        }
    }

    function _dispute(uint256 id, address by) internal {
        vm.deal(by, by.balance + FEE);
        vm.prank(by);
        escrow.openDispute{value: FEE}(id, bytes32("claim"));
    }

    function _draw(uint256 id) internal {
        vm.roll(block.number + 2);
        vm.setBlockhash(block.number - 1, keccak256(abi.encode(block.number)));
        escrow.drawJury(id);
    }

    function _jurorWallet(address a) internal view returns (Vm.Wallet memory) {
        for (uint256 i; i < 5; ++i) {
            if (jurorWallets[i].addr == a) return jurorWallets[i];
        }
        revert("unknown juror");
    }

    function _votes(uint256 id, Verdict memory v, uint256 n)
        internal
        view
        returns (address[] memory who, bytes[] memory sigs)
    {
        Dispute memory d = escrow.getDispute(id);
        bytes32 digest = escrow.verdictDigest(id, d.round, v);
        who = new address[](n);
        sigs = new bytes[](n);
        for (uint256 i; i < n; ++i) {
            who[i] = d.jurors[i];
            sigs[i] = _sign(_jurorWallet(who[i]), digest);
        }
    }

    function _resolve(uint256 id, Verdict memory v, uint256 n) internal {
        (address[] memory who, bytes[] memory sigs) = _votes(id, v, n);
        escrow.resolveDispute(id, v, who, sigs);
    }

    function _status(uint256 id) internal view returns (uint256) {
        return uint256(escrow.getOrder(id).status);
    }

    /// @dev What an account has inside the escrow, free or locked.
    function _worth(address a) internal view returns (uint256) {
        return escrow.available(a) + escrow.locked(a);
    }
}
