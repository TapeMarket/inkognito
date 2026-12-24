# How Incognito works

## Two environments

The demo build uses a simulated wallet and local balances. Market information comes from Hookit. The demo does not need a relay key or proving files.

The fork build bundles a web worker, loads the 1-input, 2-output circuit and talks to a local relay through the Vite preview proxy. The verifier and adapter are deployed on the local fork. The core comes from a pinned RAILGUN repository. The checksums record the exact artifacts in this snapshot. They do not prove the provenance of a trusted setup.

## Components

1. **Wallet.** The app requests a deterministic signature and checks that repeated signing produces the same wallet fingerprint. A signature is sensitive. Never share it.
2. **Worker.** The browser scans pool events and constructs notes and proofs. The implementation is in [engine.js](../src/engine.js).
3. **Relay.** The [server](../relay/server.cjs) validates the quote, submits the request and follows receipts. Its database and generated keys are runtime state.
4. **Contracts.** The [deposit helper](../chain/contracts/IncognitoDeposit.sol), [adapter](../chain/contracts/ExperimentalAdapt.sol), [router](../chain/contracts/IncognitoV4Router.sol) and [withdrawal helper](../chain/contracts/IncognitoNativeWithdrawal.sol) connect the pool to the swap route.

## Privacy limits

Deposits and withdrawals are observable. The swap transaction exposes its public inputs, route and amounts. A relay or RPC operator can observe connection metadata. Reusing addresses, withdrawing immediately, or trading a distinctive amount may reveal the connection between events.

## Wallet compatibility

Signing text and the derivation namespace are protocol inputs. Changing either can yield a different balance for the same address. Existing deployments must supply their original values using `VITE_SIGNING_TITLE`, `VITE_SIGNING_DOMAIN` and `VITE_KEY_NAMESPACE`. They are public build parameters. Keep credentials out of Vite variables.

The isolated fork and demo can use fresh test identities. Never use a fresh namespace to recover existing funds. Before any migration, compare the wallet fingerprint and recovery behavior on a controlled fixture. The production path rejects missing configuration and mismatched hosts.
