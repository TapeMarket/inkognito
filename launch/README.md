# Inkognito launch kit

This script prepares a **Hookit token launch on Ink**. It does not publish the protocol or enable real trading. It does not load a private key, sign, approve, or broadcast.

## Prepare

1. Run `npm run launch` for the offline checklist.
2. Run `npm run launch -- --catalog` to see the current [Hookit catalog](https://www.hookit.fun/api/agents/catalog). Review the fees, opening taxes and duration of each preset.
3. Copy `launch/config.json` into `launch-output/config.json` after creating the ignored folder. Set the confirmed symbol, permanent HTTPS image URL, public sender, pair ID and preset ID. Use the [square avatar](../brand/avatar.png) on a public host. Private repository URLs will not work as public token images.
4. Choose your maximum ETH transaction value excluding network gas. The script keeps the initial developer buy at zero and requests the platform's default payout. No optional payout override is included.

```sh
npm run launch -- --config launch-output/config.json --prepare --max-eth "$MAX_ETH"
```

The explicit prepare flag submits the metadata and public sender to [Hookit](https://www.hookit.fun/agents). Hookit may simulate the request. The script checks the reported chain, destination factory, value ceiling and response shape. It saves the unsigned result in the ignored output directory.

## Before signing

Independently verify the factory and decode the calldata. Check the recipient, supply, fees, hooks, allocations, ETH value, chain, image, ticker and any simulation result in a trusted wallet. A destination check cannot establish what the calldata does. Stop if anything differs. The manual [launch page](https://www.hookit.fun/launch) is available separately.

## Announcement draft

> Inkognito is a private trading interface for Hookit coins on Ink. Explore the demo to compare a public swap record with the wallet owner's view. The demo uses simulated balances. Real deposits are closed.

After an actual token launch, add the verified contract address, explorer URL and official website. A token listing does not establish that the shielded pool is available.
