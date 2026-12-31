// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vault} from "./Vault.sol";

/// @title JuryPool
/// @notice Open register of bonded jurors, and a random draw of three of them.
abstract contract JuryPool is Vault {
    uint256 public constant JURY_SIZE = 3;
    uint256 public constant QUORUM = 2;

    /// @notice Bond that makes flooding the pool with fake jurors cost money.
    uint256 public immutable jurorBond;

    address[] internal _pool;
    mapping(address => uint256) internal _seat; // index in _pool plus one
    mapping(address => uint256) public openCases;
    /// @dev Disputes still waiting for their draw, plus one so that the slot never goes back to zero.
    uint256 internal _waitingDraws = 1;

    event JurorJoined(address indexed juror);
    event JurorLeft(address indexed juror);

    error AlreadyJuror();
    error NotJuror();
    error JurorBusy();
    error DrawPending();
    error NotEnoughJurors();

    constructor(uint256 jurorBond_) {
        jurorBond = jurorBond_;
    }

    function joinJury() external {
        if (_seat[msg.sender] != 0) revert AlreadyJuror();
        _lock(msg.sender, jurorBond);
        _pool.push(msg.sender);
        _seat[msg.sender] = _pool.length;
        emit JurorJoined(msg.sender);
    }

    /// @dev Leaving moves the last juror into the empty seat, so it must wait while a draw is due.
    ///      Anyone can make that draw, so a juror can always clear the way.
    function leaveJury() external {
        uint256 seat = _seat[msg.sender];
        if (seat == 0) revert NotJuror();
        if (openCases[msg.sender] != 0) revert JurorBusy();
        if (_waitingDraws != 1) revert DrawPending();
        address last = _pool[_pool.length - 1];
        _pool[seat - 1] = last;
        _seat[last] = seat;
        _pool.pop();
        delete _seat[msg.sender];
        _release(msg.sender, jurorBond, 0);
        emit JurorLeft(msg.sender);
    }

    function jurorCount() external view returns (uint256) {
        return _pool.length;
    }

    function isJuror(address account) external view returns (bool) {
        return _seat[account] != 0;
    }

    /// @dev Fixes who can be drawn before the seed exists. Later jurors sit behind this limit, and
    ///      nobody can leave until the draw. Otherwise somebody who has seen the seed could add or
    ///      remove fake jurors until the draw favours them.
    function _awaitDraw() internal returns (uint40 size) {
        ++_waitingDraws;
        return uint40(_pool.length);
    }

    function _endWait() internal {
        --_waitingDraws;
    }

    /// @param n the pool size fixed by `_awaitDraw`
    /// @dev Each seat gets its own random start, then steps forward past anyone excluded.
    ///      At most 4 parties and 2 earlier picks can be skipped, so gas is bounded.
    function _draw(bytes32 seed, address[4] memory excluded, uint256 n) internal returns (address[3] memory picked) {
        for (uint256 s; s < JURY_SIZE; ++s) {
            uint256 start = n == 0 ? 0 : uint256(keccak256(abi.encode(seed, s))) % n;
            uint256 tries;
            for (; tries < n; ++tries) {
                address candidate = _pool[(start + tries) % n];
                if (_contains4(excluded, candidate) || _contains3(picked, candidate)) continue;
                picked[s] = candidate;
                ++openCases[candidate];
                break;
            }
            if (tries == n) revert NotEnoughJurors();
        }
    }

    function _contains4(address[4] memory list, address a) private pure returns (bool) {
        return a == list[0] || a == list[1] || a == list[2] || a == list[3];
    }

    function _contains3(address[3] memory list, address a) internal pure returns (bool) {
        return a == list[0] || a == list[1] || a == list[2];
    }
}
