// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {WebAuthn} from "@openzeppelin/contracts/utils/cryptography/WebAuthn.sol";
import {CustodyEscrow} from "./CustodyEscrow.sol";

/// @title InsuredCourier
/// @notice A courier account with two keys that do different jobs. The insurer's money is the bond.
///         The courier signs scans with a passkey: a fingerprint, face or PIN on their own device.
///         The courier never holds money, and the insurer never signs a scan.
/// @dev The escrow needs no change, because it already accepts ERC-1271 accounts.
contract InsuredCourier is IERC1271 {
    CustodyEscrow public immutable escrow;
    address public immutable insurer;
    /// @notice Hash of the web address the passkey was made for. Signatures from other sites fail.
    bytes32 public immutable rpIdHash;
    /// @notice The passkey's public key on the P-256 curve.
    bytes32 public immutable qx;
    bytes32 public immutable qy;

    error OnlyInsurer();
    error CallFailed();

    constructor(CustodyEscrow escrow_, bytes32 rpIdHash_, bytes32 qx_, bytes32 qy_) payable {
        (escrow, insurer, rpIdHash, qx, qy) = (escrow_, msg.sender, rpIdHash_, qx_, qy_);
        escrow_.deposit{value: msg.value}();
    }

    function isValidSignature(bytes32 digest, bytes calldata signature) external view returns (bytes4) {
        (bool ok, WebAuthn.WebAuthnAuth calldata auth) = WebAuthn.tryDecodeAuth(signature);
        ok = ok && auth.authenticatorData.length > 36 && bytes32(auth.authenticatorData[:32]) == rpIdHash
            && WebAuthn.verify(abi.encodePacked(digest), auth, qx, qy);
        return ok ? IERC1271.isValidSignature.selector : bytes4(0xffffffff);
    }

    /// @notice Add to the bond.
    function fund() external payable {
        escrow.deposit{value: msg.value}();
    }

    /// @notice Take back money that no open order has locked.
    function withdraw(uint256 amount) external {
        if (msg.sender != insurer) revert OnlyInsurer();
        escrow.withdraw(amount);
        (bool ok,) = insurer.call{value: amount}("");
        if (!ok) revert CallFailed();
    }

    /// @notice Report a hidden problem on the courier's behalf. The insurer pays the jury fee.
    function openDispute(uint256 orderId, bytes32 evidence) external payable {
        if (msg.sender != insurer) revert OnlyInsurer();
        escrow.openDispute{value: msg.value}(orderId, evidence);
    }

    receive() external payable {}
}
