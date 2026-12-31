// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title TrackRecord
/// @notice Public record of how much blame each seller, warehouse and courier has carried, per
///         parcel handled. It is used for one thing: splitting a loss when it is certain that an
///         item was damaged but no evidence says by whom. Buyers are never scored.
abstract contract TrackRecord {
    struct Record {
        uint64 handled; // completed orders in which the account held the item
        uint64 blame; // 1e6 means one whole loss
    }

    uint256 internal constant ONE = 1e6;
    /// @dev A newcomer starts as if it had caused 2 losses in 100 parcels. A bad firm gains little
    ///      by starting over under a new address, and a good firm earns its way below that.
    uint256 internal constant PRIOR_BLAME = 2 * ONE;
    uint256 internal constant PRIOR_HANDLED = 100;
    /// @dev No record counts as better than 1 loss in 200, so padding it with fake orders has a limit.
    uint256 internal constant MIN_RISK = ONE * ONE / 200;

    mapping(address => Record) public records;

    event BlameAdded(address indexed account, uint256 blame);

    /// @notice Expected loss rate, scaled by 1e12. A higher rate means a bigger share.
    function riskOf(address account) public view returns (uint256) {
        Record storage r = records[account];
        uint256 risk = (PRIOR_BLAME + r.blame) * ONE / (PRIOR_HANDLED + r.handled);
        return risk < MIN_RISK ? MIN_RISK : risk;
    }

    function _addBlame(address account, uint256 blame) internal {
        records[account].blame += uint64(blame);
        emit BlameAdded(account, blame);
    }

    function _addHandled(address account) internal {
        ++records[account].handled;
    }
}
