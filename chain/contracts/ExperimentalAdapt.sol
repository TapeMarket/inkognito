// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import {Transaction, ShieldRequest} from "railgun/contracts/logic/Globals.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IExperimentalRailgun {
    function transact(Transaction[] calldata transactions) external;
    function shield(ShieldRequest[] calldata requests) external;
}

/// @dev LOCAL EXPERIMENT ONLY. Not an audited Relay Adapt replacement.
/// Every call, recipient ciphertext, deadline and submitter is bound into the
/// real RAILGUN proof. Sponsorship is explicit: the test relayer pays all gas.
contract ExperimentalAdapt {
    using SafeERC20 for IERC20;
    struct Call { address target; bytes data; }
    IExperimentalRailgun public immutable railgun;
    bool private active;
    constructor(IExperimentalRailgun railgun_) { railgun = railgun_; }

    function intentHash(Call[] calldata calls, address submitter, uint256 deadline) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), calls, submitter, deadline));
    }

    function execute(Transaction[] calldata transactions, Call[] calldata calls, uint256 deadline) external {
        require(!active && block.timestamp <= deadline && transactions.length != 0, "invalid execution");
        bytes32 bound = intentHash(calls, msg.sender, deadline);
        for (uint256 i; i < transactions.length; ++i) {
            require(transactions[i].boundParams.adaptContract == address(this)
                && transactions[i].boundParams.adaptParams == bound, "unbound intent");
        }
        active = true;
        railgun.transact(transactions);
        for (uint256 i; i < calls.length; ++i) {
            require(calls[i].target.code.length != 0, "missing target");
            (bool ok, bytes memory result) = calls[i].target.call(calls[i].data);
            if (!ok) assembly { revert(add(result, 32), mload(result)) }
        }
        active = false;
    }

    function shieldBalance(ShieldRequest calldata recipient, uint256 minimum) external {
        require(active && msg.sender == address(this), "self only");
        require(uint8(recipient.preimage.token.tokenType) == 0 && recipient.preimage.token.tokenSubID == 0, "ERC20 only");
        IERC20 token = IERC20(recipient.preimage.token.tokenAddress);
        uint256 value = token.balanceOf(address(this));
        require(value >= minimum && value > 0 && value <= type(uint120).max, "invalid output");
        ShieldRequest[] memory requests = new ShieldRequest[](1);
        requests[0] = recipient;
        requests[0].preimage.value = uint120(value);
        token.safeApprove(address(railgun), value);
        railgun.shield(requests);
        token.safeApprove(address(railgun), 0);
        require(token.balanceOf(address(this)) == 0, "residual output");
    }
}
