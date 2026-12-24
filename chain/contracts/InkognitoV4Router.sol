// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

interface IInkognitoManager {
    struct Key { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }
    struct SwapParams { bool zeroForOne; int256 amountSpecified; uint160 sqrtPriceLimitX96; }
    function unlock(bytes calldata) external returns (bytes memory);
    function swap(Key calldata, SwapParams calldata, bytes calldata) external returns (int256);
    function sync(address) external;
    function settle() external payable returns (uint256);
    function take(address, address, uint256) external;
}

interface IInkognitoWrapped {
    function deposit() external payable;
    function withdraw(uint256) external;
}

/// @notice CANDIDATE, fork-tested only. Stateless exact-input multi-hop router for Uniswap v4
/// pools (any hook, any fee tier). Holds no funds between calls, has no owner and no upgrade.
/// The caller supplies ERC-20 input (wrapped native is unwrapped for native pools) and always
/// receives ERC-20 output (native output is wrapped), so a RAILGUN-style adapter can re-shield it.
contract InkognitoV4Router {
    struct Hop { IInkognitoManager.Key key; bool zeroForOne; bytes hookData; }

    IInkognitoManager public immutable manager;
    address public immutable wrapped;
    uint256 private entered;
    bytes32 private pending;

    error Invalid();
    error TokenFailure();

    constructor(address manager_, address wrapped_) {
        if (manager_.code.length == 0 || wrapped_.code.length == 0) revert Invalid();
        manager = IInkognitoManager(manager_);
        wrapped = wrapped_;
    }

    receive() external payable {
        if (msg.sender != wrapped && msg.sender != address(manager)) revert Invalid();
    }

    function swapExactIn(Hop[] calldata hops, address inputToken, uint256 amountIn, uint256 minimumOut, uint256 deadline)
        external returns (uint256 amountOut)
    {
        if (entered != 0 || block.timestamp > deadline || amountIn == 0 || minimumOut == 0 || hops.length == 0 || hops.length > 4) revert Invalid();
        entered = 1;
        address first = hops[0].zeroForOne ? hops[0].key.currency0 : hops[0].key.currency1;
        if (inputToken == address(0) || (first == address(0) ? inputToken != wrapped : inputToken != first)) revert Invalid();
        address cursor = first;
        for (uint256 i; i < hops.length; ++i) {
            IInkognitoManager.Key calldata k = hops[i].key;
            if (k.currency0 >= k.currency1 || (hops[i].zeroForOne ? k.currency0 : k.currency1) != cursor) revert Invalid();
            cursor = hops[i].zeroForOne ? k.currency1 : k.currency0;
        }
        address outputToken = cursor == address(0) ? wrapped : cursor;
        if (outputToken == inputToken) revert Invalid();

        uint256 inputBefore = _balance(inputToken);
        uint256 outputBefore = _balance(outputToken);
        uint256 nativeBefore = address(this).balance;
        _call(inputToken, abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), amountIn));
        if (_balance(inputToken) != inputBefore + amountIn) revert TokenFailure();
        if (first == address(0)) IInkognitoWrapped(wrapped).withdraw(amountIn);

        bytes memory request = abi.encode(hops, amountIn);
        pending = keccak256(request);
        amountOut = abi.decode(manager.unlock(request), (uint256));
        if (pending != bytes32(0)) revert Invalid();
        if (cursor == address(0)) IInkognitoWrapped(wrapped).deposit{value: amountOut}();
        if (amountOut < minimumOut || _balance(outputToken) != outputBefore + amountOut) revert Invalid();
        _call(outputToken, abi.encodeWithSignature("transfer(address,uint256)", msg.sender, amountOut));
        if (_balance(inputToken) != inputBefore || _balance(outputToken) != outputBefore || address(this).balance != nativeBefore) revert Invalid();
        entered = 0;
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(manager) || entered != 1 || pending == bytes32(0) || keccak256(data) != pending) revert Invalid();
        pending = bytes32(0);
        (Hop[] memory hops, uint256 amount) = abi.decode(data, (Hop[], uint256));
        for (uint256 i; i < hops.length; ++i) {
            Hop memory h = hops[i];
            if (amount == 0 || amount > uint256(uint128(type(int128).max))) revert Invalid();
            address input = h.zeroForOne ? h.key.currency0 : h.key.currency1;
            address output = h.zeroForOne ? h.key.currency1 : h.key.currency0;
            int256 delta = manager.swap(h.key, IInkognitoManager.SwapParams(h.zeroForOne, -int256(amount),
                h.zeroForOne ? uint160(4295128740) : uint160(1461446703485210103287273052203988822378723970341)), h.hookData);
            int128 d0 = int128(delta >> 128);
            int128 d1 = int128(delta);
            int128 din = h.zeroForOne ? d0 : d1;
            int128 dout = h.zeroForOne ? d1 : d0;
            if (din >= 0 || dout <= 0 || uint256(-int256(din)) != amount) revert Invalid();
            if (input == address(0)) {
                if (manager.settle{value: amount}() != amount) revert Invalid();
            } else {
                manager.sync(input);
                _call(input, abi.encodeWithSignature("transfer(address,uint256)", address(manager), amount));
                if (manager.settle() != amount) revert Invalid();
            }
            uint256 received = uint256(uint128(dout));
            manager.take(output, address(this), received);
            amount = received;
        }
        return abi.encode(amount);
    }

    function _balance(address token) private view returns (uint256) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSignature("balanceOf(address)", address(this)));
        if (!ok || data.length != 32) revert TokenFailure();
        return abi.decode(data, (uint256));
    }

    function _call(address token, bytes memory data) private {
        (bool ok, bytes memory result) = token.call(data);
        if (!ok || (result.length != 0 && (result.length != 32 || !abi.decode(result, (bool))))) revert TokenFailure();
    }
}
