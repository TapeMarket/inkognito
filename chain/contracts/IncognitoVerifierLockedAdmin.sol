// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import {RailgunSmartWallet} from "railgun/contracts/logic/RailgunSmartWallet.sol";
import {VerifyingKey} from "railgun/contracts/logic/Globals.sol";

/// @notice Atomically pins one verifier and permanently restricts core administration.
/// @dev No arbitrary calls, upgrades, core ownership transfer or verifier setter.
///      Operator rotation changes only who can use the restricted functions below.
/// @dev Release candidate. This does not make the upstream core or adapter audited.
contract IncognitoVerifierLockedAdmin {
    address public owner;
    address public pendingOwner;
    uint120 public constant MAX_FEE_BPS = 100;
    address payable public immutable treasury;
    bytes32 public immutable creationCodeHash;
    bytes32 public immutable verificationKeyHash;
    uint120 public immutable shieldFee;
    uint120 public immutable unshieldFee;
    address public core;

    event CoreDeployed(address indexed core, address indexed owner, address indexed treasury);

    constructor(address owner_, address payable treasury_, bytes32 creationCodeHash_, bytes32 verificationKeyHash_, uint120 shieldFee_, uint120 unshieldFee_) {
        require(block.chainid == 57073, "Ink only");
        require(owner_ != address(0) && owner_ != address(0xdead) && treasury_ != address(0) && treasury_ != owner_, "invalid roles");
        require(creationCodeHash_ != bytes32(0) && verificationKeyHash_ != bytes32(0), "missing build hashes");
        require(shieldFee_ <= MAX_FEE_BPS && unshieldFee_ <= MAX_FEE_BPS, "invalid fees");
        owner = owner_;
        treasury = treasury_;
        creationCodeHash = creationCodeHash_;
        verificationKeyHash = verificationKeyHash_;
        shieldFee = shieldFee_;
        unshieldFee = unshieldFee_;
    }

    function deploy(bytes memory creationCode, VerifyingKey calldata verificationKey) external returns (address deployed) {
        require(msg.sender == owner && core == address(0), "unauthorized or already deployed");
        require(keccak256(creationCode) == creationCodeHash, "wrong core build");
        require(keccak256(abi.encode(verificationKey)) == verificationKeyHash, "wrong verification key");
        assembly { deployed := create(0, add(creationCode, 32), mload(creationCode)) }
        require(deployed != address(0) && deployed.code.length != 0, "deployment failed");
        core = deployed;
        RailgunSmartWallet wallet = RailgunSmartWallet(deployed);
        wallet.initializeRailgunLogic(treasury, shieldFee, unshieldFee, 0, address(this));
        wallet.setVerificationKey(1, 2, verificationKey);
        // This non-upgradeable contract permanently owns the core.
        // No function can replace a verifier or transfer core ownership.
        require(wallet.owner() == address(this) && wallet.treasury() == treasury, "role mismatch");
        emit CoreDeployed(deployed, address(this), treasury);
    }

    modifier onlyAdministrator() {
        require(msg.sender == owner && core != address(0), "not administrator");
        _;
    }

    event AdministrationProposed(address indexed administrator);
    event AdministrationTransferred(address indexed previous, address indexed administrator);

    function proposeAdministrator(address next) external onlyAdministrator {
        require(next != address(0) && next != address(this), "invalid administrator");
        pendingOwner = next;
        emit AdministrationProposed(next);
    }

    function acceptAdministration() external {
        require(msg.sender == pendingOwner && msg.sender != address(0), "not pending administrator");
        emit AdministrationTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    function changeTreasury(address payable next) external onlyAdministrator {
        require(next != address(0), "invalid treasury");
        RailgunSmartWallet(core).changeTreasury(next);
    }

    function changeFee(uint120 shield, uint120 unshield, uint256 nft) external onlyAdministrator {
        require(shield <= MAX_FEE_BPS && unshield <= MAX_FEE_BPS && nft == 0, "fee cap exceeded");
        RailgunSmartWallet(core).changeFee(shield, unshield, nft);
    }

    function addToBlocklist(address[] calldata tokens) external onlyAdministrator {
        RailgunSmartWallet(core).addToBlocklist(tokens);
    }

    function removeFromBlocklist(address[] calldata tokens) external onlyAdministrator {
        RailgunSmartWallet(core).removeFromBlocklist(tokens);
    }

    function addVector(uint256 vector) external onlyAdministrator {
        RailgunSmartWallet(core).addVector(vector);
    }

    function removeVector(uint256 vector) external onlyAdministrator {
        RailgunSmartWallet(core).removeVector(vector);
    }
}
