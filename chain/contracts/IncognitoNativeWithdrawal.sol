// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

interface IIncognitoNativeWrapped {
    function balanceOf(address) external view returns (uint256);
    function transferFrom(address, address, uint256) external returns (bool);
    function withdraw(uint256) external;
}

/// Converts one proof-bound withdrawal to native ETH so the recipient needs no gas.
/// No owner and no sweep path.
contract IncognitoNativeWithdrawal {
    IIncognitoNativeWrapped public immutable wrapped;
    address public immutable relayAdapt;
    address public immutable railgun;
    bool private active;

    event NativeWithdrawal(address indexed recipient, uint256 amount);

    constructor(address wrapped_, address relayAdapt_, address railgun_) {
        require(wrapped_.code.length != 0 && relayAdapt_.code.length != 0 && railgun_.code.length != 0, "missing contract");
        require(wrapped_ != relayAdapt_ && wrapped_ != railgun_ && relayAdapt_ != railgun_, "invalid contracts");
        wrapped = IIncognitoNativeWrapped(wrapped_);
        relayAdapt = relayAdapt_;
        railgun = railgun_;
    }

    function unwrapTo(address payable recipient, uint256 amount) external {
        require(msg.sender == relayAdapt && !active, "adapter only");
        require(amount != 0 && recipient != address(0) && recipient != relayAdapt && recipient != railgun
            && recipient != address(this) && recipient != address(wrapped), "invalid withdrawal");
        active = true;
        uint256 tokenBefore = wrapped.balanceOf(address(this));
        uint256 nativeBefore = address(this).balance;
        require(wrapped.transferFrom(msg.sender, address(this), amount), "transfer failed");
        require(wrapped.balanceOf(address(this)) == tokenBefore + amount, "inexact input");
        wrapped.withdraw(amount);
        require(address(this).balance == nativeBefore + amount && wrapped.balanceOf(address(this)) == tokenBefore, "inexact unwrap");
        (bool sent,) = recipient.call{value: amount}("");
        require(sent, "recipient rejected ETH");
        require(address(this).balance >= nativeBefore, "residue consumed");
        active = false;
        emit NativeWithdrawal(recipient, amount);
    }

    receive() external payable { require(active && msg.sender == address(wrapped), "wrapped only"); }
}

