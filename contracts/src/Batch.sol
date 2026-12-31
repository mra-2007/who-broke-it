// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Batch
/// @notice Not part of the protocol and not deployed by us. On public chains the app sends batches
///         through Multicall3, which is already there. The practice chain has no Multicall3, so it
///         uses this stand-in with the same `aggregate3` interface.
contract Batch {
    struct Call3 {
        address target;
        bool allowFailure;
        bytes callData;
    }

    struct Result {
        bool success;
        bytes returnData;
    }

    error CallFailed(uint256 index);

    function aggregate3(Call3[] calldata calls) external payable returns (Result[] memory results) {
        results = new Result[](calls.length);
        for (uint256 i; i < calls.length; ++i) {
            (bool ok, bytes memory data) = calls[i].target.call(calls[i].callData);
            if (!ok && !calls[i].allowFailure) revert CallFailed(i);
            results[i] = Result(ok, data);
        }
    }
}
