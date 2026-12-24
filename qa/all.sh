#!/bin/bash
# Four users on four coins plus the relay attacks, all at once.
cd "$(dirname "$0")/.." || exit 1
node qa/attack.cjs &
COIN=HKT SHOTS=1 timeout 110 node qa/e2e.mjs &
COIN=MONEO SHOTS=1 MOBILE=1 timeout 110 node qa/e2e.mjs &
COIN=EQUI timeout 110 node qa/e2e.mjs &
COIN=INKMAS timeout 110 node qa/e2e.mjs &
wait
tail -n 3 logs/relay.log
