// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title CastFunder
/// @notice Demo helper, not part of the protocol. Splits one payment of test ETH among the demo
///         accounts inside its constructor, so setting up a live demo takes one transaction.
contract CastFunder {
    error TransferFailed();

    constructor(address payable[] memory to, uint256[] memory amounts) payable {
        for (uint256 i; i < to.length; ++i) {
            (bool ok,) = to[i].call{value: amounts[i]}("");
            if (!ok) revert TransferFailed();
        }
    }
}
