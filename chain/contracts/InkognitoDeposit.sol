// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import {ShieldRequest} from "railgun/contracts/logic/Globals.sol";

interface IInkognitoWeth {
    function deposit() external payable;
    function approve(address, uint256) external returns (bool);
    function balanceOf(address) external view returns (uint256);
}
interface IInkognitoCore { function shield(ShieldRequest[] calldata) external; }

/// @notice One-transaction ETH deposit into the private pool, with a beta size limit.
/// No owner, no funds held between calls. The limit covers this path only: the core
/// itself is unmodified and accepts direct deposits of any size.
contract InkognitoDeposit {
    IInkognitoWeth public immutable weth;
    IInkognitoCore public immutable core;
    uint256 public immutable maximum;

    constructor(IInkognitoWeth weth_, IInkognitoCore core_, uint256 maximum_) {
        require(address(weth_).code.length != 0 && address(core_).code.length != 0 && maximum_ != 0 && maximum_ <= type(uint120).max, "invalid setup");
        weth = weth_; core = core_; maximum = maximum_;
    }

    function deposit(ShieldRequest calldata request) external payable {
        require(msg.value != 0 && msg.value <= maximum, "over beta limit");
        require(request.preimage.value == msg.value && request.preimage.token.tokenAddress == address(weth)
            && uint8(request.preimage.token.tokenType) == 0 && request.preimage.token.tokenSubID == 0, "bad request");
        uint256 before = weth.balanceOf(address(this));
        weth.deposit{value: msg.value}();
        require(weth.approve(address(core), msg.value), "approve failed");
        ShieldRequest[] memory requests = new ShieldRequest[](1);
        requests[0] = request;
        core.shield(requests);
        require(weth.balanceOf(address(this)) == before, "residual");
    }
}
