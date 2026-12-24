# Local Ink fork

Use Linux, Node 24, Git, Bash, curl, Foundry with Anvil on PATH, and a dedicated working directory. Run from the repository root.

```sh
npm ci
npm run contracts
npm run build:fork
bash scripts/stack.sh start
```

The stack binds to loopback. Open http://127.0.0.1:4395 and use a disposable browser profile. The relay uses port 8795 and Anvil uses 18650. Override the public fork endpoint with `INK_RPC` if needed. Keep RPC credentials out of command history.

The deployment checks for Anvil and a loopback URL. The fork uses chain ID 57073. A matching chain ID alone does not distinguish it from Ink mainnet. Use throwaway accounts only. The script refuses to replace an existing data directory.

```sh
node qa/e2e.mjs
bash scripts/stack.sh stop
```

Stop the stack from the same directory. Keep the local data, logs and process files private. The demo build and the fork are separate. No command in this guide creates a live token or publishes the protocol.
