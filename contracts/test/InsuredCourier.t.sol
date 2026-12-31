// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {WebAuthn} from "@openzeppelin/contracts/utils/cryptography/WebAuthn.sol";
import {Vm} from "forge-std/Test.sol";
import {Base} from "./Base.t.sol";
import {CustodyEscrow} from "../src/CustodyEscrow.sol";
import {InsuredCourier} from "../src/InsuredCourier.sol";
import {Condition, HandoverSigs, Scan, Status} from "../src/Types.sol";

contract InsuredCourierTest is Base {
    uint256 internal constant KEY = 0xA11CE;
    uint256 internal constant N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551;
    bytes32 internal constant SITE = sha256("mra-2007.github.io");
    address internal insurer = makeAddr("insurer");
    InsuredCourier internal account;
    uint256 internal id;

    function setUp() public override {
        super.setUp();
        (uint256 x, uint256 y) = vm.publicKeyP256(KEY);
        vm.deal(insurer, 10 ether);
        bytes32 site = SITE; // a precompile call, which would use up the prank
        vm.prank(insurer);
        account = new InsuredCourier{value: 2 ether}(escrow, site, bytes32(x), bytes32(y));
        bytes memory sig = _sign(tag, escrow.registerDigest(seller.addr));
        vm.prank(seller.addr);
        id = escrow.list(warehouse.addr, address(account), tag.addr, PRICE, RETURN_WINDOW, LEG_TIMEOUT, sig);
        vm.prank(buyer.addr);
        escrow.buy{value: PRICE}(id);
        Scan memory s = _scan(Condition.Perfect);
        bytes32 d = escrow.handoverDigest(id, 0, s);
        escrow.handover(id, s, HandoverSigs(_sign(seller, d), _sign(warehouse, d), _sign(tag, d)));
    }

    /// @dev What a phone returns for `digest`. `flags` 0x05 means present and verified.
    function _passkey(uint256 key, bytes32 digest, bytes32 site, bytes1 flags) internal pure returns (bytes memory) {
        bytes memory data = abi.encodePacked(site, flags, uint32(1));
        string memory json = string.concat(
            '{"type":"webauthn.get","challenge":"',
            Base64.encodeURL(abi.encodePacked(digest)),
            '","origin":"https://mra-2007.github.io","crossOrigin":false}'
        );
        (bytes32 r, bytes32 s) = vm.signP256(key, sha256(abi.encodePacked(data, sha256(bytes(json)))));
        if (uint256(s) > N / 2) s = bytes32(N - uint256(s));
        return abi.encode(r, s, uint256(23), uint256(1), data, json);
    }

    function _pickup(bytes memory courierSig, Scan memory s) internal {
        bytes32 d = escrow.handoverDigest(id, 1, s);
        escrow.handover(id, s, HandoverSigs(_sign(warehouse, d), courierSig, _sign(tag, d)));
    }

    function test_FingerprintSigns_InsurersMoneyIsTheBond_AndPaysForDamage() public {
        Scan memory s = _scan(Condition.Perfect);
        _pickup(_passkey(KEY, escrow.handoverDigest(id, 1, s), SITE, 0x05), s);
        assertEq(escrow.locked(address(account)), 1.15 ether);

        Scan memory broken = _scan(Condition.Damaged);
        bytes32 d = escrow.handoverDigest(id, 2, broken);
        escrow.handover(id, broken, HandoverSigs(_passkey(KEY, d, SITE, 0x05), _sign(buyer, d), _sign(tag, d)));
        vm.prank(buyer.addr);
        escrow.settle(id);
        assertEq(_worth(address(account)), 1.4 ether);
        vm.prank(insurer);
        account.withdraw(1.4 ether);
        assertEq(insurer.balance, 9.4 ether);
    }

    function test_BadPasskeySignaturesAreRefused() public {
        Scan memory s = _scan(Condition.Perfect);
        bytes32 d = escrow.handoverDigest(id, 1, s);
        bytes memory e = abi.encodeWithSelector(CustodyEscrow.BadSignature.selector, address(account));
        bytes[6] memory bad = [
            _passkey(0xBAD, d, SITE, 0x05), // another person's device
            _passkey(KEY, d, sha256("evil.example"), 0x05), // another website
            _passkey(KEY, d, SITE, 0x01), // no fingerprint, face or PIN
            _passkey(KEY, escrow.handoverDigest(id, 1, _scan(Condition.Damaged)), SITE, 0x05), // another scan
            bytes(""),
            abi.encodePacked(bytes32(uint256(1)), bytes32(uint256(2)))
        ];
        for (uint256 i; i < 6; ++i) {
            bytes32 dd = escrow.handoverDigest(id, 1, s);
            HandoverSigs memory h = HandoverSigs(_sign(warehouse, dd), bad[i], _sign(tag, dd));
            vm.expectRevert(e);
            escrow.handover(id, s, h);
        }
    }

    function test_LockedMoneyStays_AndOnlyTheInsurerCanTouchTheRest() public {
        Scan memory s = _scan(Condition.Perfect);
        _pickup(_passkey(KEY, escrow.handoverDigest(id, 1, s), SITE, 0x05), s);
        vm.expectRevert(InsuredCourier.OnlyInsurer.selector);
        account.withdraw(1);
        vm.prank(insurer);
        vm.expectRevert();
        account.withdraw(1 ether);
        vm.prank(insurer);
        account.withdraw(0.85 ether);
    }

    function testFuzz_GarbageSignaturesNeverPass(bytes calldata junk) public view {
        assertEq(account.isValidSignature(bytes32(uint256(1)), junk), bytes4(0xffffffff));
    }
}
