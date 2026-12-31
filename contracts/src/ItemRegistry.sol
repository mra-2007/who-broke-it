// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Condition} from "./Types.sol";

/// @dev The life of one physical item, keyed by the key inside its NFC chip.
struct Passport {
    address origin; // first seller to register the item
    Condition condition; // carried from sale to sale, never improves
    uint32 timesSold;
    address owner; // only the owner can list it
    uint96 openOrder; // an item can be in one order at a time
}

/// @title ItemRegistry
/// @notice Gives every unit its own identity and history.
///         - Counterfeits: a buyer can trace an item to the first seller that registered it.
///         - Commingling: units are never "equivalent stock". Each belongs to one seller.
///         - Returns: a returned, damaged item cannot be listed again as new.
abstract contract ItemRegistry {
    mapping(address => Passport) internal _passports;

    event ItemRegistered(address indexed tag, address indexed origin);
    event ItemTransferred(address indexed tag, address indexed from, address indexed to);

    error NotItemOwner(address owner);
    error ItemInOrder(uint256 orderId);
    error ItemIsLost();

    function passportOf(address tag) external view returns (Passport memory) {
        return _passports[tag];
    }

    function _register(address tag, address origin) internal {
        Passport storage p = _passports[tag];
        p.origin = origin;
        p.owner = origin;
        emit ItemRegistered(tag, origin);
    }

    /// @return condition the last recorded condition, which the new order starts from
    function _openItem(address tag, address seller, uint256 orderId) internal returns (Condition condition) {
        Passport storage p = _passports[tag];
        if (p.owner != seller) revert NotItemOwner(p.owner);
        if (p.openOrder != 0) revert ItemInOrder(p.openOrder);
        condition = p.condition;
        if (condition == Condition.Lost) revert ItemIsLost();
        p.openOrder = uint96(orderId);
    }

    function _closeItem(address tag, Condition condition, address owner, bool sold) internal {
        Passport storage p = _passports[tag];
        p.openOrder = 0;
        p.condition = condition;
        if (sold) {
            emit ItemTransferred(tag, p.owner, owner);
            p.owner = owner;
            ++p.timesSold;
        }
    }
}
