// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Vault
/// @notice Internal balances. Every payout is a credit that its owner withdraws, so a
///         recipient that rejects ETH can never block somebody else's settlement.
abstract contract Vault is ReentrancyGuard {
    /// @notice Money an account can withdraw, or use as a bond, right now.
    mapping(address => uint256) public available;
    /// @notice Money an account has locked behind open orders or a juror seat.
    mapping(address => uint256) public locked;

    event Deposited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    error InsufficientBond(address account, uint256 needed, uint256 available);
    error TransferFailed();

    function deposit() external payable {
        available[msg.sender] += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external nonReentrant {
        uint256 have = available[msg.sender];
        if (have < amount) revert InsufficientBond(msg.sender, amount, have);
        available[msg.sender] = have - amount;
        emit Withdrawn(msg.sender, amount);
        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function _lock(address account, uint256 amount) internal {
        uint256 have = available[account];
        if (have < amount) revert InsufficientBond(account, amount, have);
        available[account] = have - amount;
        locked[account] += amount;
    }

    /// @dev Ends a lock of `amount`. `charge` is taken away for others, the rest is freed.
    function _release(address account, uint256 amount, uint256 charge) internal {
        locked[account] -= amount;
        available[account] += amount - charge;
    }

    function _credit(address account, uint256 amount) internal {
        available[account] += amount;
    }
}
