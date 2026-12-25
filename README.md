<p align="center"><img src="brand/banner.png" alt="Inkognito · Private trading for Hookit coins on Ink" width="100%"></p>

# Inkognito

Inkognito is a private swap interface for Hookit coins on Ink. The browser builds a proof of funds, a relay submits the swap, and the output returns to the pool. The public swap still reveals its size and timing.

[Website](https://inkog.xyz) | [Open the app](https://inkog.xyz/app) | [X](https://x.com/Inkognitodotxyz)

**Ink mainnet** The live app and relay are experimental and use real funds. No independent audit has been completed. This repository contains the demo and local fork tests. Its code differs from the live deployment.

**$INKOG contract on Ink** [`0x08775f7506A93A776808893BBf329951211E0d28`](https://explorer.inkonchain.com/address/0x08775f7506A93A776808893BBf329951211E0d28)

[Architecture](docs/architecture.md) · [Local fork](docs/fork.md) · [Launch kit](launch/README.md) · [Security](SECURITY.md) · [Brand assets](brand/)

## Run the demo

Use Node.js 24 and npm. No seed phrase, deposit or funded wallet is needed.

```sh
npm ci
npm run check
npm test
npm run build
```

The Vercel-ready demo is in `dist-look/`. Its read-only coin feed lives in `hosting/api/coins.js`. For local development, run `npm run dev:demo` and visit [localhost](http://127.0.0.1:4396). The demo relies on access to the Hookit feed.

## What happens during a swap?

| Step | Where it runs | Public information |
| --- | --- | --- |
| Deposit | Deposit contract | Source address and amount |
| Prove | Browser worker | The proof is submitted with the transaction |
| Swap | Relay and router | Relay address, asset pair, size and timing |
| Withdraw | Native withdrawal contract | Recipient and amount |

Matching amounts, timing, a small pool, and network metadata can still connect activity. Read the [privacy limits](docs/architecture.md#privacy-limits) before evaluating the design.

## Source map

| Path | Contents |
| --- | --- |
| [src](src/) | Wallet, trade UI, browser worker and proof engine |
| [chain](chain/) | Solidity contracts, pinned upstream integration and local deployment |
| [relay](relay/) | Quote checks, transaction submission and SQLite indexing |
| [public](public/) | Interface assets, circuit files and interaction code |
| [qa](qa/) | Browser flows and local fork checks |
| [launch](launch/) | Hookit configuration, launch notes and unsigned transaction workflow |

## Verify a build

```sh
npm run contracts
npm run build:fork
npm run test:ui
```

The first command downloads the [pinned RAILGUN source](https://github.com/Railgun-Privacy/contract/tree/36bcf5ed7cf94bfafb6e1a303e1832c769c16780) and compiles locally. The UI test requires Chrome. Set `CHROME_BIN` if it is outside the default Linux path.

Inkognito is an independent project. Ink, Kraken, Hookit and RAILGUN do not operate it.
